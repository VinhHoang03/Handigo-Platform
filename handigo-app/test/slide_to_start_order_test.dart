import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:handigo_app/app/theme/app_theme.dart';
import 'package:handigo_app/features/provider/presentation/slide_to_start_order.dart';

Future<void> showControl(
  WidgetTester tester,
  Future<void> Function() action, {
  bool enabled = true,
  bool busy = false,
  ThemeData? theme,
  double scale = 1,
  String label = 'Trượt để bắt đầu xử lý',
}) => tester.pumpWidget(
  MaterialApp(
    theme: theme,
    builder: (context, child) => MediaQuery(
      data: MediaQuery.of(
        context,
      ).copyWith(textScaler: TextScaler.linear(scale)),
      child: child!,
    ),
    home: Scaffold(
      body: Center(
        child: SizedBox(
          width: 320,
          child: RepaintBoundary(
            key: const ValueKey('slide-preview'),
            child: SlideToStartOrder(
              onConfirmed: action,
              enabled: enabled,
              busy: busy,
              label: label,
            ),
          ),
        ),
      ),
    ),
  ),
);
Finder get handle => find.byKey(const ValueKey('start-order-slide-handle'));

Future<List<Color>> trackColors(WidgetTester tester, String state) async {
  final boundary = tester.renderObject<RenderRepaintBoundary>(
    find.byKey(const ValueKey('slide-preview')),
  );
  final colors = await tester.runAsync(() async {
    final image = await boundary.toImage();
    try {
      if (const bool.fromEnvironment('PROVIDER_PREVIEW')) {
        final png = await image.toByteData(format: ui.ImageByteFormat.png);
        await File(
          '.dart_tool/provider-slide-$state.png',
        ).writeAsBytes(png!.buffer.asUint8List());
      }
      final pixels = (await image.toByteData())!;
      return [
        for (final (x, y) in [
          (65, 12),
          (255, 12),
          (164, 17),
          (164, 5),
          (2, image.height ~/ 2),
        ])
          Color.fromARGB(
            255,
            pixels.getUint8((y * image.width + x) * 4),
            pixels.getUint8((y * image.width + x) * 4 + 1),
            pixels.getUint8((y * image.width + x) * 4 + 2),
          ),
      ];
    } finally {
      image.dispose();
    }
  });
  return colors!;
}

void main() {
  for (final theme in [AppTheme.light, AppTheme.dark]) {
    final mode = theme.brightness.name;
    testWidgets(
      'Viền tím có sẵn, đi theo nút kéo và giữ ở cuối khi xử lý ($mode)',
      (tester) async {
        final pending = Completer<void>();
        final scheme = theme.colorScheme;
        Future<void> show({bool busy = false}) => showControl(
          tester,
          () => pending.future,
          busy: busy,
          theme: theme,
          scale: mode == 'dark' ? 2 : 1,
          label: 'Đã đến nơi',
        );
        await show();
        expect(await trackColors(tester, '$mode-ready'), [
          scheme.surfaceContainerLow,
          scheme.surfaceContainerLow,
          scheme.surfaceContainerLow,
          scheme.surfaceContainerLow,
          scheme.primary,
        ]);

        final start = tester.getTopLeft(handle).dx;
        final drag = await tester.startGesture(tester.getCenter(handle));
        await drag.moveBy(const Offset(25, 0));
        await drag.moveBy(const Offset(85, 0));
        await tester.pump();
        expect(tester.getTopLeft(handle).dx, closeTo(start + 110, 1));
        expect(await trackColors(tester, '$mode-dragging'), [
          scheme.primary,
          scheme.surfaceContainerLow,
          scheme.primary,
          scheme.surfaceContainerLow,
          scheme.primary,
        ]);

        await drag.moveBy(const Offset(154, 0));
        await drag.up();
        await show(busy: true);
        await tester.pump(const Duration(milliseconds: 200));
        expect(tester.getTopLeft(handle).dx, start + 264);
        expect(find.byType(CircularProgressIndicator), findsOneWidget);
        expect(await trackColors(tester, '$mode-loading'), [
          scheme.primary,
          scheme.primary,
          scheme.primary,
          scheme.primary,
          scheme.primary,
        ]);

        pending.complete();
        await show();
        await tester.pumpAndSettle();
        expect(tester.getTopLeft(handle).dx, start);
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets('Chạm nút, chạm đường trượt và kéo chưa hết không bắt đầu đơn', (
    tester,
  ) async {
    var calls = 0;
    await showControl(tester, () async {
      calls++;
    });
    await tester.tap(handle);
    await tester.tap(find.text('Trượt để bắt đầu xử lý'));
    await tester.drag(handle, const Offset(100, 0));
    await tester.pumpAndSettle();
    expect(calls, 0);
    expect(tester.getTopLeft(handle).dx, 244);
  });
  testWidgets(
    'Kéo hết từ trái sang phải chỉ gửi một lần trong lúc đang xử lý',
    (tester) async {
      var calls = 0;
      final pending = Completer<void>();
      await showControl(tester, () {
        calls++;
        return pending.future;
      });
      await tester.drag(handle, const Offset(264, 0));
      await tester.pump();
      expect(calls, 1);
      expect(find.text('Đang xử lý...'), findsOneWidget);
      await tester.drag(handle, const Offset(264, 0));
      expect(calls, 1);
      pending.complete();
      await tester.pumpAndSettle();
      expect(find.text('Trượt để bắt đầu xử lý'), findsOneWidget);
    },
  );
  testWidgets(
    'Kéo ngược chiều, kéo trên đường trượt và nút bị khóa không xác nhận',
    (tester) async {
      var calls = 0;
      await showControl(tester, () async {
        calls++;
      });
      await tester.drag(handle, const Offset(-264, 0));
      await tester.drag(
        find.text('Trượt để bắt đầu xử lý'),
        const Offset(264, 0),
      );
      await tester.pumpAndSettle();
      expect(calls, 0);
      await showControl(tester, () async {
        calls++;
      }, enabled: false);
      await tester.drag(handle, const Offset(264, 0));
      await tester.pumpAndSettle();
      expect(calls, 0);
    },
  );
}
