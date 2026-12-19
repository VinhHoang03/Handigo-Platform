import 'dart:io';
import 'dart:ui' as ui;

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:handigo_app/app/theme/app_theme.dart';
import 'package:handigo_app/core/network/api_client.dart';
import 'package:handigo_app/core/network/api_exception.dart';
import 'package:handigo_app/features/orders/domain/order_summary.dart';
import 'package:handigo_app/features/provider/data/provider_repository.dart';
import 'package:handigo_app/features/provider/presentation/completion_screen.dart';
import 'package:handigo_app/features/provider/presentation/provider_screens.dart';
import 'package:image_picker/image_picker.dart';
// Tái sử dụng giao diện kiểm thử có sẵn của image_picker.
// ignore: depend_on_referenced_packages
import 'package:image_picker_platform_interface/image_picker_platform_interface.dart'
    as picker;

class _Picker extends picker.ImagePickerPlatform {
  final files = <XFile>[];

  @override
  Future<XFile?> getImageFromSource({
    required picker.ImageSource source,
    picker.ImagePickerOptions options = const picker.ImagePickerOptions(),
  }) async => files.removeAt(0);
}

class _Repository extends ProviderRepository {
  _Repository() : super(ApiClient(Dio(), CookieJar()));

  final uploads = <String>[];
  final submissions = <List<String>>[];

  @override
  Future<String> uploadEvidence(XFile file) async {
    uploads.add(file.path);
    return 'https://example.test/${file.path}';
  }

  @override
  Future<void> completeOrder(
    String id,
    List<String> evidence,
    String note, {
    RepairQuotation? quotation,
  }) async {
    submissions.add(evidence);
    if (submissions.length == 1) {
      throw const ApiException('Chưa thể gửi nghiệm thu.');
    }
  }
}

XFile _image(String path) => XFile.fromData(
  File('assets/avatars/provider-male.jpg').readAsBytesSync(),
  path: path,
  mimeType: 'image/jpeg',
);

Future<void> _capture(WidgetTester tester, String state) async {
  if (!const bool.fromEnvironment('PROVIDER_PREVIEW')) return;
  final images = find.byType(Image).evaluate().toList();
  await tester.runAsync(() async {
    for (final element in images) {
      await precacheImage((element.widget as Image).image, element);
    }
  });
  await tester.pump();
  final boundary = tester.renderObject<RenderRepaintBoundary>(
    find.byKey(const ValueKey('completion-preview')),
  );
  await tester.runAsync(() async {
    final image = await boundary.toImage();
    try {
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      await File(
        '.dart_tool/provider-completion-$state.png',
      ).writeAsBytes(bytes!.buffer.asUint8List());
    } finally {
      image.dispose();
    }
  });
}

void main() {
  for (final theme in [AppTheme.light, AppTheme.dark]) {
    final mode = theme.brightness.name;
    testWidgets('Xem lớn và loại ảnh đã tải khỏi lần gửi lại ($mode)', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      final oldPicker = picker.ImagePickerPlatform.instance;
      final imagePicker = _Picker()
        ..files.addAll([_image('anh-1.jpg'), _image('anh-2.jpg')]);
      picker.ImagePickerPlatform.instance = imagePicker;
      addTearDown(() => picker.ImagePickerPlatform.instance = oldPicker);
      final repository = _Repository();
      await tester.pumpWidget(
        ProviderScope(
          overrides: [providerRepositoryProvider.overrideWithValue(repository)],
          child: RepaintBoundary(
            key: const ValueKey('completion-preview'),
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: theme,
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context).copyWith(
                  textScaler: TextScaler.linear(mode == 'dark' ? 2 : 1),
                ),
                child: child!,
              ),
              home: Builder(
                builder: (context) => Scaffold(
                  body: TextButton(
                    onPressed: () => Navigator.push<bool>(
                      context,
                      MaterialPageRoute(
                        builder: (_) =>
                            const CompletionScreen(orderId: 'order'),
                      ),
                    ),
                    child: const Text('Mở nghiệm thu'),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Mở nghiệm thu'));
      await tester.pumpAndSettle();
      final submit = find.widgetWithText(FilledButton, 'Xác nhận hoàn thành');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await _capture(tester, '$mode-empty');

      for (final action in ['Thư viện', 'Chụp ảnh']) {
        await tester.ensureVisible(find.text(action));
        await tester.tap(find.text(action));
        await tester.pumpAndSettle();
      }
      expect(find.text('2/5'), findsOneWidget);
      await _capture(tester, '$mode-photos');
      final preview = find.byTooltip('Xem ảnh 1');
      await tester.ensureVisible(preview);
      await tester.tap(preview);
      await tester.pumpAndSettle();
      expect(find.text('Ảnh nghiệm thu 1'), findsOneWidget);
      expect(
        tester
            .widget<InteractiveViewer>(find.byType(InteractiveViewer))
            .maxScale,
        4,
      );
      await _capture(tester, '$mode-preview');
      await tester.tap(find.byTooltip('Đóng ảnh'));
      await tester.pumpAndSettle();

      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(find.text('Chưa thể gửi nghiệm thu.'), findsOneWidget);
      expect(repository.uploads, ['anh-1.jpg', 'anh-2.jpg']);
      final remove = find.byTooltip('Xóa ảnh 1');
      await tester.ensureVisible(remove);
      await tester.tap(remove);
      await tester.pumpAndSettle();
      expect(find.text('1/5'), findsOneWidget);

      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(repository.uploads, ['anh-1.jpg', 'anh-2.jpg']);
      expect(repository.submissions, [
        ['https://example.test/anh-1.jpg', 'https://example.test/anh-2.jpg'],
        ['https://example.test/anh-2.jpg'],
      ]);
      expect(find.byType(CompletionScreen), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }
}
