import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:handigo_app/features/account/domain/account_models.dart';
import 'package:handigo_app/features/account/presentation/provider_complaints_screen.dart';

void main() {
  Future<void> show(WidgetTester tester, Map<String, dynamic> json) =>
      tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            home: Scaffold(
              body: ComplaintAgainstMeCard(
                item: ComplaintAgainstMe.fromJson({
                  '_id': 'r1',
                  'title': 'Sửa chưa đạt',
                  'description': 'Vòi nước vẫn rỉ',
                  'status': 'pending',
                  ...json,
                }),
              ),
            ),
          ),
        ),
      );

  testWidgets('còn hạn thì hiện nút phản hồi', (tester) async {
    await show(tester, {'canRespond': true});
    expect(find.text('Phản hồi'), findsOneWidget);
  });

  testWidgets('đã bị phạt thì hiện hình thức và không cho phản hồi', (
    tester,
  ) async {
    await show(tester, {
      'canRespond': false,
      'penalty': {'type': 'RESTRICT_ORDER_RECEIVING'},
    });
    expect(find.text('Hình thức xử lý: Hạn chế nhận đơn'), findsOneWidget);
    expect(find.text('Phản hồi'), findsNothing);
  });
}
