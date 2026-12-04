import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:handigo_app/core/network/realtime_connection.dart';
import 'package:handigo_app/features/call/presentation/call_controller.dart';

class _Connection extends Fake implements RealtimeConnection {
  final source = StreamController<({String name, dynamic data})>.broadcast(
    sync: true,
  );
  final sent = <String>[];
  bool held = false;
  @override
  Stream<({String name, dynamic data})> get events => source.stream;
  @override
  set inCall(bool value) => held = value;
  @override
  void emit(
    String event,
    Map<String, dynamic> data, {
    void Function(dynamic)? ack,
  }) => sent.add(event);
}

void main() {
  testWidgets('Nhận cuộc gọi đến và đóng khi người gọi hủy', (tester) async {
    final connection = _Connection();
    final controller = CallController(connection);
    addTearDown(controller.dispose);
    connection.source.add((
      name: 'call:incoming',
      data: {
        'callId': 'call',
        'orderCode': 'HD1',
        'caller': {'fullName': 'Khách'},
        'iceServers': <dynamic>[],
      },
    ));
    expect(controller.phase, CallPhase.incoming);
    expect(controller.peerName, 'Khách');
    expect(connection.held, isTrue);
    connection.source.add((
      name: 'call:ended',
      data: {'callId': 'khac', 'reason': 'ended'},
    ));
    expect(controller.phase, CallPhase.incoming);
    connection.source.add((
      name: 'call:ended',
      data: {'callId': 'call', 'reason': 'cancelled'},
    ));
    expect(controller.phase, CallPhase.ended);
    expect(connection.held, isFalse);
    await tester.pump(const Duration(seconds: 3));
    expect(controller.phase, CallPhase.idle);
  });
}
