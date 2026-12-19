import 'dart:async';
import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import '../../../app/providers/app_providers.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/realtime_connection.dart';
import '../../auth/domain/app_user.dart';

enum CallPhase { idle, outgoing, incoming, connecting, connected, ended }

const _endMessages = {
  'ended': 'Cuộc gọi đã kết thúc.',
  'rejected': 'Người nhận đã từ chối cuộc gọi.',
  'cancelled': 'Người gọi đã hủy cuộc gọi.',
  'missed': 'Cuộc gọi không được trả lời.',
  'disconnected': 'Mất kết nối, cuộc gọi đã kết thúc.',
  'answered_elsewhere': 'Cuộc gọi đã được trả lời trên thiết bị khác.',
};

/// Tạm tắt gọi thoại; đổi thành true để bật lại lớp cuộc gọi và nút gọi trong chat.
const bool voiceCallEnabled = false;

final callControllerProvider = Provider<CallController?>((ref) {
  if (!voiceCallEnabled) return null;
  final connection = ref.watch(realtimeConnectionProvider);
  final allowed = ref.watch(
    authControllerProvider.select(
      (auth) =>
          auth.user?.role == UserRole.customer ||
          auth.user?.canAccessProvider == true,
    ),
  );
  if (connection == null || !allowed) return null;
  final controller = CallController(connection, ringer: _AssetRinger());
  ref.onDispose(controller.dispose);
  return controller;
});

abstract class CallRinger {
  Future<void> start();
  Future<void> stop();
  void dispose();
}

class _AssetRinger implements CallRinger {
  AudioPlayer? _player;
  bool _ringing = false;

  @override
  Future<void> start() async {
    _ringing = true;
    try {
      final player = _player ??= AudioPlayer();
      await player.setReleaseMode(ReleaseMode.loop);
      await player.play(AssetSource('audio/assignment-alert.wav'));
      if (!_ringing) await player.stop();
    } catch (_) {
      // Không phát được chuông thì màn hình cuộc gọi vẫn hiển thị.
    }
  }

  @override
  Future<void> stop() async {
    _ringing = false;
    try {
      await _player?.stop();
    } catch (_) {
      // Lỗi âm thanh không chặn cuộc gọi.
    }
  }

  @override
  void dispose() {
    _ringing = false;
    unawaited(
      _player?.dispose().catchError((Object _) {}) ?? Future<void>.value(),
    );
  }
}

/// Tài nguyên của một cuộc gọi; tác vụ bất đồng bộ của phiên cũ tự bỏ qua.
class _Session {
  _Session([this.id, this.iceServers = const []]);
  String? id;
  List<dynamic> iceServers;
  RTCPeerConnection? peer;
  MediaStream? stream;
  RTCVideoRenderer? remoteAudio;
  bool remoteReady = false;
  final candidates = <RTCIceCandidate>[];
}

class CallController extends ChangeNotifier {
  CallController(this._connection, {this.ringer}) {
    _subscription = _connection.events.listen(_onEvent);
  }
  final RealtimeConnection _connection;
  final CallRinger? ringer;
  late final StreamSubscription<dynamic> _subscription;
  _Session? _session;
  Timer? _ticker, _dismissTimer;
  DateTime? _connectedAt;
  bool _disposed = false;

  CallPhase phase = CallPhase.idle;
  String peerName = '', orderCode = '', message = '';
  bool muted = false, speaker = false;
  Duration get duration => _connectedAt == null
      ? Duration.zero
      : DateTime.now().difference(_connectedAt!);

  void _update(CallPhase next) {
    if (_disposed) return;
    phase = next;
    _connection.inCall = next != CallPhase.idle && next != CallPhase.ended;
    if (next == CallPhase.incoming) {
      unawaited(ringer?.start() ?? Future<void>.value());
    } else {
      unawaited(ringer?.stop() ?? Future<void>.value());
    }
    notifyListeners();
  }

  void _reset(String name, String order) {
    _dismissTimer?.cancel();
    peerName = name;
    orderCode = order;
    message = '';
    muted = false;
    speaker = false;
    _connectedAt = null;
  }

  Future<void> start(String conversationId, String name) async {
    if (_session != null) return;
    final session = _session = _Session();
    _reset(name, '');
    _update(CallPhase.outgoing);
    try {
      if (!await _openMicrophone(session)) return;
      final data =
          await _connection.request('call:start', {
                'conversationId': conversationId,
              })
              as Map;
      final id = data['callId'] as String;
      if (_session != session) {
        _connection.emit('call:end', {'callId': id}, ack: (_) {});
        return;
      }
      session.id = id;
      session.iceServers = data['iceServers'] as List? ?? const [];
    } catch (error) {
      if (_session == session) _finish(_describe(error));
    }
  }

  Future<void> accept() async {
    final session = _session;
    if (session?.id == null || phase != CallPhase.incoming) return;
    _update(CallPhase.connecting);
    try {
      if (!await _openMicrophone(session!)) return;
      await _createPeer(session);
      if (_session != session) return;
      await _connection.request('call:accept', {'callId': session.id});
    } catch (error) {
      if (_session == session) hangUp(_describe(error));
    }
  }

  void hangUp([String text = 'Cuộc gọi đã kết thúc.']) {
    final id = _session?.id;
    if (id != null) _connection.emit('call:end', {'callId': id}, ack: (_) {});
    _finish(text);
  }

  void dismiss() {
    _dismissTimer?.cancel();
    if (phase == CallPhase.ended) _update(CallPhase.idle);
  }

  void toggleMute() {
    muted = !muted;
    for (final track in _session?.stream?.getAudioTracks() ?? const []) {
      track.enabled = !muted;
    }
    notifyListeners();
  }

  Future<void> toggleSpeaker() async {
    speaker = !speaker;
    notifyListeners();
    await Helper.setSpeakerphoneOn(speaker);
  }

  String _describe(Object error) => error is ApiException
      ? error.message
      : 'Không thể thực hiện cuộc gọi. Hãy kiểm tra quyền micro.';

  Future<bool> _openMicrophone(_Session session) async {
    final stream = await navigator.mediaDevices.getUserMedia({
      'audio': true,
      'video': false,
    });
    if (_session != session) {
      await _closeStream(stream);
      return false;
    }
    session.stream = stream;
    return true;
  }

  Future<void> _createPeer(_Session session) async {
    final peer = await createPeerConnection({
      'iceServers': session.iceServers,
      'sdpSemantics': 'unified-plan',
    });
    if (_session != session) {
      await peer.close();
      return;
    }
    session.peer = peer;
    for (final track in session.stream!.getTracks()) {
      await peer.addTrack(track, session.stream!);
    }
    peer.onIceCandidate = (candidate) {
      if (_session != session || candidate.candidate == null) return;
      _connection.emit('call:signal', {
        'callId': session.id,
        'candidate': candidate.toMap(),
      }, ack: (_) {});
    };
    peer.onTrack = (event) async {
      // Điện thoại tự phát âm thanh; bản web cần gắn luồng vào renderer.
      if (!kIsWeb || _session != session || event.streams.isEmpty) return;
      final renderer = session.remoteAudio ??= RTCVideoRenderer();
      await renderer.initialize();
      if (_session == session) renderer.srcObject = event.streams.first;
    };
    peer.onConnectionState = (state) {
      if (_session != session) return;
      if (state == RTCPeerConnectionState.RTCPeerConnectionStateConnected &&
          _connectedAt == null) {
        _connectedAt = DateTime.now();
        _ticker = Timer.periodic(
          const Duration(seconds: 1),
          (_) => notifyListeners(),
        );
        _update(CallPhase.connected);
      } else if (state == RTCPeerConnectionState.RTCPeerConnectionStateFailed) {
        hangUp('Không thể kết nối âm thanh giữa hai thiết bị.');
      }
    };
  }

  void _onEvent(({String name, dynamic data}) event) {
    if (event.name == 'disconnect') {
      if (_session != null) _finish(_endMessages['disconnected']!);
      return;
    }
    if (!event.name.startsWith('call:') || event.data is! Map) return;
    final data = event.data as Map;
    final id = data['callId'];
    if (id is! String) return;
    if (event.name == 'call:incoming') {
      if (_session != null) return;
      _session = _Session(id, data['iceServers'] as List? ?? const []);
      final caller = data['caller'];
      _reset(
        caller is Map ? '${caller['fullName']}' : 'Người dùng Handigo',
        '${data['orderCode'] ?? ''}',
      );
      _update(CallPhase.incoming);
      return;
    }
    final session = _session;
    if (session == null || session.id != id) return;
    if (event.name == 'call:accepted') unawaited(_offer(session));
    if (event.name == 'call:signal') unawaited(_signal(session, data));
    if (event.name == 'call:ended') {
      _finish(_endMessages[data['reason']] ?? _endMessages['ended']!);
    }
  }

  Future<void> _offer(_Session session) async {
    _update(CallPhase.connecting);
    try {
      await _createPeer(session);
      if (_session != session) return;
      await _sendDescription(session, await session.peer!.createOffer());
    } catch (_) {
      if (_session == session) hangUp('Không thể thiết lập cuộc gọi.');
    }
  }

  Future<void> _sendDescription(
    _Session session,
    RTCSessionDescription description,
  ) async {
    await session.peer!.setLocalDescription(description);
    await _connection.request('call:signal', {
      'callId': session.id,
      'description': {'type': description.type, 'sdp': description.sdp},
    });
  }

  Future<void> _signal(_Session session, Map data) async {
    final peer = session.peer;
    if (peer == null) return;
    try {
      final candidate = data['candidate'];
      if (candidate is Map) {
        final item = RTCIceCandidate(
          candidate['candidate'] as String?,
          candidate['sdpMid'] as String?,
          (candidate['sdpMLineIndex'] as num?)?.toInt(),
        );
        // Ứng viên ICE có thể tới trước mô tả phiên nên cần xếp hàng.
        if (session.remoteReady) {
          await peer.addCandidate(item);
        } else {
          session.candidates.add(item);
        }
        return;
      }
      final description = data['description'];
      if (description is! Map) return;
      await peer.setRemoteDescription(
        RTCSessionDescription(
          description['sdp'] as String?,
          description['type'] as String?,
        ),
      );
      session.remoteReady = true;
      while (session.candidates.isNotEmpty) {
        await peer.addCandidate(session.candidates.removeAt(0));
      }
      if (description['type'] == 'offer') {
        await _sendDescription(session, await peer.createAnswer());
      }
    } catch (_) {
      if (_session == session) hangUp('Không thể thiết lập cuộc gọi.');
    }
  }

  Future<void> _closeStream(MediaStream stream) async {
    for (final track in stream.getTracks()) {
      await track.stop();
    }
    await stream.dispose();
  }

  Future<void> _release(_Session session) async {
    try {
      if (session.stream != null) await _closeStream(session.stream!);
      await session.peer?.close();
      session.remoteAudio?.srcObject = null;
      await session.remoteAudio?.dispose();
    } catch (_) {
      // Thiết bị có thể đã tự giải phóng tài nguyên âm thanh.
    }
  }

  void _finish(String text) {
    final session = _session;
    _session = null;
    _ticker?.cancel();
    if (session != null) unawaited(_release(session));
    message = text;
    _update(CallPhase.ended);
    _dismissTimer?.cancel();
    if (!_disposed) _dismissTimer = Timer(const Duration(seconds: 3), dismiss);
  }

  @override
  void dispose() {
    if (_session != null) hangUp();
    _disposed = true;
    _ticker?.cancel();
    _dismissTimer?.cancel();
    unawaited(_subscription.cancel());
    ringer?.dispose();
    super.dispose();
  }
}
