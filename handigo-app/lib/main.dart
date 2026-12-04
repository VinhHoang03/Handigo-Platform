import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'app/routing/app_router.dart';
import 'app/theme/app_theme.dart';
import 'core/network/realtime_connection.dart';
import 'features/booking/presentation/booking_provider.dart';
import 'features/call/presentation/call_gate.dart';
import 'features/provider/presentation/provider_assignment_gate.dart';
import 'features/provider/presentation/provider_location_gate.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ProviderScope(child: HandigoApp()));
}

class HandigoApp extends ConsumerWidget {
  const HandigoApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(realtimeConnectionProvider);
    ref.watch(bookingDraftPersistenceProvider);
    return MaterialApp.router(
      title: 'Handigo',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      darkTheme: AppTheme.dark,
      themeMode: ThemeMode.light,
      routerConfig: ref.watch(appRouterProvider),
      locale: const Locale('vi', 'VN'),
      supportedLocales: const [Locale('vi', 'VN'), Locale('en', 'US')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      builder: (context, child) {
        // Thanh điều hướng được ẩn nên khi bàn phím mở, vùng đệm đáy cũ sẽ
        // cộng thêm vào SafeArea và tạo khoảng trắng lớn phía trên bàn phím.
        final media = MediaQuery.of(context);
        final keyboardOpen = media.viewInsets.bottom > 0;
        return MediaQuery(
          data: keyboardOpen
              ? media.copyWith(
                  padding: media.padding.copyWith(bottom: 0),
                  viewPadding: media.viewPadding.copyWith(bottom: 0),
                )
              : media,
          child: CallGate(
            child: ProviderLocationGate(
              child: ProviderAssignmentGate(
                child: child ?? const SizedBox.shrink(),
              ),
            ),
          ),
        );
      },
    );
  }
}
