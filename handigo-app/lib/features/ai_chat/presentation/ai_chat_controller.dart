import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/legacy.dart';
import 'package:image_picker/image_picker.dart';
import '../../../app/providers/app_providers.dart';
import '../../../core/network/api_exception.dart';
import '../data/ai_chat_repository.dart';

final aiChatRepositoryProvider = Provider<AiChatRepository>(
  (ref) => AiChatRepository(ref.watch(apiClientProvider)),
);

final aiChatControllerProvider = ChangeNotifierProvider<AiChatController>((
  ref,
) {
  ref.watch(authControllerProvider.select((auth) => auth.user?.id));
  return AiChatController(ref.watch(aiChatRepositoryProvider));
});

String _newId() {
  final random = Random.secure();
  final bytes = List.generate(16, (_) => random.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  final hex = bytes
      .map((value) => value.toRadixString(16).padLeft(2, '0'))
      .join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}

class AiChatController extends ChangeNotifier {
  AiChatController(this._repository) {
    load();
  }
  final AiChatRepository _repository;
  String _sessionId = _newId();
  Map<String, dynamic>? _pendingRequest;
  final _paidBookings = <String>{};
  Map<String, dynamic>? session;
  bool busy = false;
  bool _disposed = false;
  String? error;
  String? bookingPaymentNotice;
  String get sessionId => _sessionId;
  bool get canSwitchSession =>
      !busy && _pendingRequest == null && !needsReconciliation;
  List<String> get attachments {
    final values = (session?['bookingDraft'] as Map?)?['values'] as Map?;
    return (values?['customerAttachments'] as List? ?? [])
        .whereType<String>()
        .toList();
  }

  Future<Map<String, dynamic>> history(int page) => _repository.history(page);
  Future<String> uploadAttachment(XFile file) =>
      _repository.uploadAttachment(_sessionId, file);
  Future<bool> selectSession(String id) async {
    if (!canSwitchSession) return false;
    await _run(() async => _apply(await _repository.getSession(id)));
    return error == null && _sessionId == id;
  }

  List<Map<String, dynamic>> get messages =>
      (session?['messages'] as List? ?? []).cast<Map<String, dynamic>>();
  Map<String, dynamic>? get confirmation =>
      session?['pendingConfirmation'] as Map<String, dynamic>?;
  Map<String, dynamic>? get bookingPolicies {
    final action = confirmation;
    if (action?['tool'] != 'create_booking') return null;
    final preview = action?['preview'] as Map?;
    final version = preview?['policyVersion'];
    final policies = preview?['bookingPolicies'];
    if (version is! String ||
        !RegExp(r'^[a-f\d]{64}$').hasMatch(version) ||
        policies is! Map ||
        policies['version'] != version) {
      return null;
    }
    return Map<String, dynamic>.from(policies);
  }

  Map<String, dynamic>? get payment =>
      session?['payment'] as Map<String, dynamic>?;
  bool get needsReconciliation => session?['requiresReconciliation'] == true;
  bool get needsNewSession => session?['requiresNewSession'] == true;
  bool get canReplaceInterruptedMessage {
    final interrupted = session?['interruptedRequest'] as Map?;
    return session?['state'] == 'FAILED' &&
        _pendingRequest != null &&
        interrupted?['message'] is String &&
        _pendingRequest?['requestId'] == interrupted?['requestId'] &&
        !needsReconciliation &&
        confirmation == null;
  }

  bool get canSend =>
      !busy &&
      !needsReconciliation &&
      !needsNewSession &&
      ((_pendingRequest == null && error == null) ||
          canReplaceInterruptedMessage);
  bool get canReset =>
      !busy &&
      error == null &&
      confirmation == null &&
      !needsReconciliation &&
      _pendingRequest == null;
  bool get canCheckPayment =>
      !busy &&
      error == null &&
      _pendingRequest == null &&
      confirmation == null &&
      payment != null &&
      (!needsNewSession || needsReconciliation);
  bool get canReconcileBooking =>
      !busy &&
      error == null &&
      _pendingRequest == null &&
      needsReconciliation &&
      messages.any((message) {
        final action = message['confirmation'] as Map<String, dynamic>?;
        return action?['tool'] == 'create_booking' &&
            ['UNKNOWN', 'EXECUTING'].contains(action?['status']);
      });

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  void _apply(Map<String, dynamic> value, {bool notifyPayment = false}) {
    session = value;
    _sessionId = value['sessionId'] as String;
    bookingPaymentNotice = null;
    final currentPayment = payment;
    final orderId = currentPayment?['orderId'];
    if (currentPayment != null &&
        orderId is String &&
        (currentPayment['status'] == 'paid' &&
                currentPayment['paymentType'] == 'full' ||
            currentPayment['status'] == 'deposit_paid' &&
                currentPayment['paymentType'] == 'inspection_deposit') &&
        messages.any((message) {
          final booking = (message['confirmation'] as Map?)?['booking'] as Map?;
          return booking?['orderId'] == orderId;
        }) &&
        _paidBookings.add(orderId) &&
        notifyPayment) {
      bookingPaymentNotice =
          'Đặt lịch thành công. Mã đơn ${currentPayment['orderCode']}.';
    }
    final interrupted = value['interruptedRequest'] as Map<String, dynamic>?;
    _pendingRequest = interrupted != null && !needsReconciliation
        ? {...interrupted, 'sessionId': _sessionId}
        : null;
    error = _pendingRequest == null
        ? null
        : canReplaceInterruptedMessage
        ? 'Tin nhắn đã được lưu. Bạn có thể thử lại hoặc gửi tin nhắn khác.'
        : 'Lượt xử lý trước bị gián đoạn. Nhấn Thử lại để tiếp tục.';
  }

  Future<void> _run(Future<void> Function() action) async {
    if (busy || _disposed) return;
    busy = true;
    error = null;
    _notify();
    try {
      await action();
    } catch (failure) {
      error = failure is ApiException
          ? failure.message
          : 'Trợ lý chưa thể trả lời. Vui lòng thử lại.';
    } finally {
      busy = false;
      _notify();
    }
  }

  Future<void> load() => _run(() async {
    final latest = await _repository.latest();
    if (latest != null) _apply(latest);
  });

  Future<void> send(
    String text, {
    List<String>? attachments,
    Map<String, dynamic>? bookingAction,
  }) async {
    final content = text.trim();
    if (!canSend || content.isEmpty || content.length > 4000) return;
    _pendingRequest = {
      'sessionId': _sessionId,
      'requestId': _newId(),
      'message': content,
      'bookingAction': ?bookingAction,
      if (attachments != null)
        'customerAttachments': List<String>.of(attachments),
    };
    await _submit();
  }

  Future<void> updateBooking(Map<String, dynamic> patch, int revision) async {
    final draft = session?['bookingDraft'] as Map?;
    if (!canSend ||
        draft == null ||
        draft['revision'] != revision ||
        !['active', 'paused'].contains(draft['status']) ||
        draft['orderId'] != null) {
      return;
    }
    await send(
      'Cập nhật thông tin bản nháp đặt dịch vụ.',
      bookingAction: {'type': 'update', 'revision': revision, 'patch': patch},
    );
  }

  Future<void> managePlan(String action, {String? itemId}) async {
    final plan = session?['bookingPlan'] as Map?;
    if (!canSend ||
        plan == null ||
        (confirmation != null && confirmation!['tool'] != 'create_booking')) {
      return;
    }
    await send(
      'Cập nhật danh sách yêu cầu đặt dịch vụ.',
      bookingAction: {
        'type': 'plan',
        'plan': {
          'action': action,
          'planId': plan['id'],
          'revision': plan['revision'],
          'itemId': ?itemId,
        },
      },
    );
  }

  Future<void> decide(String decision, {bool policyAccepted = false}) async {
    if (!canSend ||
        _pendingRequest != null ||
        confirmation == null ||
        !['CONFIRM', 'REJECT'].contains(decision)) {
      return;
    }
    final needsConsent =
        decision == 'CONFIRM' && confirmation!['tool'] == 'create_booking';
    final policies = bookingPolicies;
    if (needsConsent && (!policyAccepted || policies == null)) return;
    _pendingRequest = {
      'sessionId': _sessionId,
      'requestId': _newId(),
      'confirmation': {
        'actionId': confirmation!['actionId'],
        'decision': decision,
        if (needsConsent)
          'policyConsent': {'accepted': true, 'version': policies!['version']},
      },
    };
    await _submit();
  }

  Future<void> checkPayment() async {
    if (!canCheckPayment) return;
    _pendingRequest = {
      'sessionId': _sessionId,
      'requestId': _newId(),
      'paymentStatus': {'orderId': payment!['orderId']},
    };
    await _submit();
  }

  Future<void> checkBooking() async {
    if (!canReconcileBooking) return;
    _pendingRequest = {
      'sessionId': _sessionId,
      'requestId': _newId(),
      'message': 'Kiểm tra kết quả tạo đơn đã xác nhận; không tạo lại đơn.',
    };
    await _submit();
  }

  Future<void> _submit() => _run(() async {
    // Giữ nguyên requestId khi thử lại để tránh thực hiện thao tác hai lần.
    _apply(
      await _repository.send(Map.of(_pendingRequest!)),
      notifyPayment: true,
    );
  });

  Future<void> retry() => _pendingRequest != null ? _submit() : load();

  Future<void> reset() async {
    if (!canReset) return;
    await _run(() async => _apply(await _repository.reset(_sessionId)));
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
