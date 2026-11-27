import 'dart:async';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:handigo_app/core/network/api_client.dart';
import 'package:handigo_app/core/network/api_exception.dart';
import 'package:handigo_app/features/provider/data/provider_location_service.dart';

class _Location extends GeolocatorPlatform {
  bool enabled = true;
  LocationPermission permission = LocationPermission.whileInUse;
  LocationPermission requestedPermission = LocationPermission.whileInUse;
  int requests = 0;
  int reads = 0, subscriptions = 0;
  double latitude = 10.8, accuracy = 5;
  DateTime Function() now = DateTime.now;
  Completer<Position>? pendingPosition;
  final positions = StreamController<Position>.broadcast();
  LocationSettings? streamSettings;
  @override
  Stream<Position> getPositionStream({LocationSettings? locationSettings}) {
    subscriptions++;
    streamSettings = locationSettings;
    return positions.stream;
  }

  @override
  Future<bool> isLocationServiceEnabled() async => enabled;
  @override
  Future<LocationPermission> checkPermission() async => permission;
  @override
  Future<LocationPermission> requestPermission() async {
    requests++;
    return requestedPermission;
  }

  @override
  Future<Position> getCurrentPosition({
    LocationSettings? locationSettings,
  }) async {
    reads++;
    return pendingPosition == null ? sample() : await pendingPosition!.future;
  }

  Position sample({double? lat, double? precision, DateTime? timestamp}) =>
      Position(
        longitude: 106.7,
        latitude: lat ?? latitude,
        timestamp: timestamp ?? now(),
        accuracy: precision ?? accuracy,
        altitude: 0,
        altitudeAccuracy: 0,
        heading: 0,
        headingAccuracy: 0,
        speed: 0,
        speedAccuracy: 0,
      );
}

class _Api extends ApiClient {
  _Api() : super(Dio(), CookieJar());
  Map<String, dynamic>? payload;
  final uploads = <Map<String, dynamic>>[];
  bool fail = false;
  Completer<void>? response;
  @override
  Future<Map<String, dynamic>> request(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? data,
    Map<String, dynamic>? query,
    bool authenticated = false,
    Duration? receiveTimeout,
  }) async {
    expectSync(path, '/locations/me');
    expectSync(method, 'PUT');
    expectSync(authenticated, isTrue);
    if (fail) throw const ApiException('Lỗi kết nối thử nghiệm');
    await response?.future;
    payload = data;
    uploads.add(Map.of(data!));
    return {'data': {}};
  }
}

void main() {
  late _Location location;
  late _Api api;
  late ProviderLocationService service;
  setUp(() {
    final previous = GeolocatorPlatform.instance;
    location = _Location();
    GeolocatorPlatform.instance = location;
    addTearDown(() => GeolocatorPlatform.instance = previous);
    addTearDown(location.positions.close);
    api = _Api();
    addTearDown(api.close);
    service = ProviderLocationService(api);
    addTearDown(() => service.dispose());
  });

  test('Lấy GPS và gửi tọa độ đúng API có xác thực', () async {
    await service.synchronize(shouldUpload: () => true);
    expect(api.payload, containsPair('latitude', 10.8));
    expect(api.payload, containsPair('longitude', 106.7));
    expect(api.payload!['accuracy'], 5);
    expect(
      api.payload!['capturedAt'],
      service.synchronizedPosition!.timestamp.millisecondsSinceEpoch,
    );
  });

  for (final accuracy in [127.0, 300.0]) {
    test('Cập nhật vị trí chấp nhận sai số $accuracy m', () async {
      location.accuracy = accuracy;
      await service.synchronize(shouldUpload: () => true);
      expect(api.uploads.length, 1);
      expect(service.synchronizedPosition?.accuracy, accuracy);
    });
    test('Đã đến nơi chấp nhận sai số $accuracy m', () async {
      location.accuracy = accuracy;
      await service.synchronize(shouldUpload: () => true, forArrival: true);
      expect(api.uploads.length, 1);
      expect(service.synchronizedPosition?.accuracy, accuracy);
    });
  }

  for (final forArrival in [false, true]) {
    testWidgets(
      forArrival
          ? 'Đã đến nơi từ chối sai số 301 m'
          : 'Cập nhật vị trí từ chối sai số 301 m',
      (tester) async {
        location.accuracy = 301;
        final result = expectLater(
          service.synchronize(shouldUpload: () => true, forArrival: forArrival),
          throwsA(isA<ApiException>()),
        );
        await tester.pump();
        await tester.pump(const Duration(seconds: 12));
        await result;
        expect(api.uploads, isEmpty);
      },
    );
  }

  for (final stale in [false, true]) {
    testWidgets('Chờ mẫu GPS tốt hơn khi mẫu đầu ${stale ? 'cũ' : 'nhiễu'}', (
      tester,
    ) async {
      final first = Completer<Position>();
      location.pendingPosition = first;
      final result = service.synchronize(shouldUpload: () => true);
      first.complete(
        location.sample(
          precision: stale ? 5 : 800,
          timestamp: stale
              ? DateTime.now().subtract(const Duration(minutes: 2))
              : null,
        ),
      );
      await tester.pump();
      expect(api.payload, isNull);
      location.positions.add(location.sample(lat: 10.9));
      await tester.pump();
      await result;
      expect(api.payload!['latitude'], 10.9);
      expect(location.positions.hasListener, isFalse);
    });
  }

  testWidgets('Hết thời gian chờ báo sai số cụ thể và hủy luồng đo', (
    tester,
  ) async {
    location.accuracy = 800;
    final result = expectLater(
      service.synchronize(shouldUpload: () => true),
      throwsA(
        isA<ApiException>().having(
          (error) => error.message,
          'thông báo',
          contains('800 m'),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 12));
    await result;
    expect(api.payload, isNull);
    expect(location.positions.hasListener, isFalse);
  });

  testWidgets('Sai lệch đồng hồ được phân biệt với sai số GPS', (tester) async {
    final first = Completer<Position>();
    location.pendingPosition = first;
    final result = expectLater(
      service.synchronize(shouldUpload: () => true),
      throwsA(
        isA<ApiException>().having(
          (error) => error.message,
          'thông báo',
          contains('ngày giờ tự động'),
        ),
      ),
    );
    first.complete(
      location.sample(
        timestamp: DateTime.now().add(const Duration(minutes: 2)),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 12));
    await result;
    expect(api.payload, isNull);
  });

  test(
    'Bật nhận việc dùng lại mẫu GPS mới, còn tải lại thủ công vẫn lấy mẫu mới',
    () async {
      await service.synchronize(shouldUpload: () => true);
      expect(location.reads, 1);
      await service.synchronize(
        shouldUpload: () => true,
        useCachedPosition: true,
      );
      expect(location.reads, 1);
      await service.synchronize(shouldUpload: () => true);
      expect(api.uploads[1]['capturedAt'], api.uploads[0]['capturedAt']);
      expect(location.reads, 2);
    },
  );

  test('Không dùng mẫu GPS cũ hoặc sai số lớn để bật nhanh', () async {
    final time = DateTime.now();
    var current = time;
    final cached = ProviderLocationService(api, now: () => current);
    addTearDown(cached.dispose);
    location.now = () => current;
    await cached.synchronize(shouldUpload: () => true);
    final before = location.reads;
    current = time.add(const Duration(seconds: 31));
    await cached.synchronize(shouldUpload: () => true, useCachedPosition: true);
    expect(location.reads, before + 1);
    location.accuracy = 100;
    await cached.synchronize(shouldUpload: () => true);
    final beforeCoarse = location.reads;
    await cached.synchronize(shouldUpload: () => true, useCachedPosition: true);
    expect(location.reads, beforeCoarse + 1);
  });

  test(
    'Vị trí tính khoảng cách vẫn có khi lưu máy chủ lỗi và khi dừng theo dõi',
    () async {
      api.fail = true;
      await expectLater(
        service.synchronize(shouldUpload: () => true),
        throwsA(isA<ApiException>()),
      );
      expect(service.currentPosition?.latitude, 10.8);
      expect(service.synchronizedPosition, isNull);
      service.stop();
      expect(service.currentPosition?.latitude, 10.8);
    },
  );
  testWidgets(
    'GPS tự động có sai số lớn không phủ nhận lần đồng bộ vừa thành công',
    (tester) async {
      location.accuracy = 100;
      await service.synchronize(shouldUpload: () => true);
      service.start(shouldUpload: () => true);
      await tester.pump();
      location.positions.add(location.sample(precision: 100));
      await tester.pump();
      expect(api.uploads.length, 1);
      expect(service.error, isNull);
      service.stop();
    },
  );
  test(
    'Tải lại thủ công nhận vị trí có sai số lớn hơn ngưỡng theo dõi di chuyển',
    () async {
      location.accuracy = 100;
      await service.synchronize(shouldUpload: () => true);
      expect(api.payload, containsPair('latitude', 10.8));
      expect(api.payload, containsPair('longitude', 106.7));
      expect(api.payload!['accuracy'], 100);
    },
  );

  test('Tải lại thủ công lưu mẫu mới dù di chuyển dưới 25m', () async {
    await service.synchronize(shouldUpload: () => true);
    location.latitude = 10.80005;
    await service.synchronize(shouldUpload: () => true);
    expect(api.payload!['latitude'], 10.80005);
  });

  testWidgets('Tải lại thủ công chờ lượt tự động rồi đo một mẫu mới', (
    tester,
  ) async {
    final pending = Completer<Position>();
    location.pendingPosition = pending;
    service.start(shouldUpload: () => true);
    await tester.pump();
    final reload = service.synchronize(shouldUpload: () => true);
    location.pendingPosition = null;
    location.latitude = 10.9;
    pending.complete(location.sample(lat: 10.8));
    await tester.pump();
    await reload;
    expect(location.reads, 2);
    expect(api.payload!['latitude'], 10.9);
    service.stop();
  });

  testWidgets('Mẫu GPS chính xác thay thế mốc tải lại có sai số lớn', (
    tester,
  ) async {
    var now = DateTime.now();
    location.now = () => now;
    service.dispose();
    service = ProviderLocationService(api, now: () => now);
    location.accuracy = 100;
    await service.synchronize(shouldUpload: () => true);
    service.start(shouldUpload: () => true);
    await tester.pump();
    now = now.add(const Duration(seconds: 5));
    location.positions.add(location.sample(lat: 10.80005, precision: 5));
    await tester.pump();
    expect(api.uploads.length, 2);
    expect(api.payload!['latitude'], 10.80005);
    now = now.add(const Duration(seconds: 5));
    location.positions.add(location.sample(lat: 10.9, precision: 301));
    await tester.pump();
    expect(api.uploads.length, 2);
    service.stop();
  });
  test('Xin quyền khi chưa cấp rồi lưu vị trí', () async {
    location.permission = LocationPermission.denied;
    await service.synchronize(shouldUpload: () => true);
    expect(location.requests, 1);
    expect(api.payload, isNotNull);
  });
  test('GPS tắt không gửi vị trí và báo lỗi rõ ràng', () async {
    location.enabled = false;
    await expectLater(
      service.synchronize(shouldUpload: () => true),
      throwsA(
        isA<ApiException>().having(
          (e) => e.message,
          'thông báo',
          contains('bật vị trí'),
        ),
      ),
    );
    expect(api.payload, isNull);
  });
  for (final permission in [
    LocationPermission.denied,
    LocationPermission.deniedForever,
  ]) {
    test('Quyền $permission không gửi tọa độ', () async {
      location.permission = permission;
      location.requestedPermission = permission;
      await expectLater(
        service.synchronize(shouldUpload: () => true),
        throwsA(isA<ApiException>()),
      );
      expect(api.payload, isNull);
    });
  }
  test('Không gửi GPS nếu đã rời phiên tài khoản', () async {
    await service.synchronize(shouldUpload: () => false);
    expect(api.payload, isNull);
  });
  test('Phân biệt lấy GPS thành công với lưu máy chủ thất bại', () async {
    api.fail = true;
    await expectLater(
      service.synchronize(shouldUpload: () => true),
      throwsA(
        isA<ApiException>().having(
          (e) => e.message,
          'thông báo',
          contains('chưa lưu được'),
        ),
      ),
    );
  });

  testWidgets('Giới hạn tần suất gửi GPS theo chu kỳ nhận việc', (
    tester,
  ) async {
    var now = DateTime.now();
    location.now = () => now;
    service.dispose();
    service = ProviderLocationService(api, now: () => now);
    service.start(shouldUpload: () => true);
    await tester.pump();
    expect(location.streamSettings!.distanceFilter, 25);
    expect(service.error, isNull, reason: service.error?.message);
    expect(api.uploads.length, 1);
    for (final offset in [0.00005, 0.0001, 0.00015, 0.0002]) {
      now = now.add(const Duration(seconds: 5));
      location.positions.add(location.sample(lat: 10.8 + offset));
      await tester.pump();
    }
    expect(api.uploads.length, 1);
    // Chưa đến chu kỳ gửi thì chỉ cập nhật GPS trong bộ nhớ.
    now = now.add(const Duration(seconds: 5));
    location.positions.add(location.sample(lat: 10.8003));
    await tester.pump();
    expect(api.uploads.length, 1);
    now = now.add(ProviderLocationService.checkInterval);
    location.positions.add(location.sample(lat: 10.80025));
    await tester.pump();
    expect(api.uploads.length, 2);
    expect(api.payload!['latitude'], 10.80025);
    expect(location.subscriptions, 1);
    service.stop();
  });

  testWidgets('Đứng yên vẫn gửi mẫu GPS mới đúng chu kỳ nhận việc', (
    tester,
  ) async {
    var now = DateTime.now();
    location.now = () => now;
    service.dispose();
    service = ProviderLocationService(api, now: () => now);
    service.start(shouldUpload: () => true);
    await tester.pump();
    expect(location.reads, 1);
    now = now.add(
      ProviderLocationService.checkInterval - const Duration(seconds: 1),
    );
    await tester.pump(
      ProviderLocationService.checkInterval - const Duration(seconds: 1),
    );
    expect(location.reads, 1);
    expect(api.uploads.length, 1);
    now = now.add(const Duration(seconds: 1));
    location.latitude = 10.8001;
    await tester.pump(const Duration(seconds: 1));
    expect(location.reads, 2);
    expect(api.uploads.length, 2);
    expect(api.payload!['latitude'], 10.8001);
    service.stop();
  });

  testWidgets('Không gửi mẫu sai số lớn hoặc đã cũ; phục hồi khi GPS tốt', (
    tester,
  ) async {
    service.start(shouldUpload: () => true);
    await tester.pump();
    location.positions.add(location.sample(lat: 10.81, precision: 301));
    await tester.pump();
    expect(api.uploads.length, 1);
    expect(service.error, isNull);
    location.positions.add(
      location.sample(
        lat: 10.81,
        timestamp: DateTime.now().subtract(const Duration(minutes: 2)),
      ),
    );
    await tester.pump();
    expect(api.uploads.length, 1);
    location.positions.add(location.sample());
    await tester.pump();
    expect(service.error, isNull);
    service.stop();
  });

  testWidgets('Cảnh báo khi mốc GPS quá hạn và phục hồi khi có mẫu tốt', (
    tester,
  ) async {
    var now = DateTime.now();
    location.now = () => now;
    service.dispose();
    service = ProviderLocationService(api, now: () => now);
    service.start(shouldUpload: () => true);
    await tester.pump();
    now = now.add(
      ProviderLocationService.noisySampleGrace + const Duration(seconds: 1),
    );
    location.positions.add(location.sample(precision: 301));
    await tester.pump();
    expect(api.uploads.length, 1);
    expect(service.error, isNotNull);
    location.positions.add(location.sample(precision: 5));
    await tester.pump();
    expect(api.uploads.length, 2);
    expect(service.error, isNull);
    service.stop();
  });

  testWidgets('Không lấy GPS chồng nhau và không gửi sau khi tắt nhận việc', (
    tester,
  ) async {
    location.pendingPosition = Completer<Position>();
    service.start(shouldUpload: () => true);
    await tester.pump();
    final refresh = service.check(force: true);
    await tester.pump();
    expect(location.reads, 1);
    service.stop();
    location.pendingPosition!.complete(location.sample());
    await tester.pump();
    await refresh;
    expect(api.uploads, isEmpty);
    expect(location.positions.hasListener, isFalse);
    await tester.pump(const Duration(seconds: 60));
    expect(location.reads, 1);
  });

  testWidgets('Lưu thất bại không đổi mốc; mẫu sau vẫn thử gửi lại', (
    tester,
  ) async {
    var now = DateTime.now();
    location.now = () => now;
    service.dispose();
    service = ProviderLocationService(api, now: () => now);
    service.start(shouldUpload: () => true);
    await tester.pump();
    now = now.add(ProviderLocationService.checkInterval);
    api.fail = true;
    location.positions.add(location.sample(lat: 10.8003));
    await tester.pump();
    expect(api.uploads.length, 1);
    expect(service.error, isNotNull);
    api.fail = false;
    location.positions.add(location.sample(lat: 10.8003));
    await tester.pump();
    expect(api.uploads.length, 2);
    expect(service.error, isNull);
    service.stop();
  });

  testWidgets(
    'Bật lại khi lượt đo cũ chưa xong vẫn đo mới và không gửi mẫu cũ',
    (tester) async {
      final pending = Completer<Position>();
      location.pendingPosition = pending;
      service.start(shouldUpload: () => true);
      await tester.pump();
      expect(location.reads, 1);
      service.stop();
      service.start(shouldUpload: () => true);
      await tester.pump();
      expect(location.reads, 1);
      location.pendingPosition = null;
      pending.complete(location.sample(lat: 10.9));
      await tester.pump();
      expect(location.reads, 2);
      expect(api.uploads.length, 1);
      expect(api.payload!['latitude'], 10.8);
      service.stop();
    },
  );

  testWidgets('GPS sai số 300m vẫn tự cập nhật, không cần tải lại thủ công', (
    tester,
  ) async {
    var now = DateTime.now();
    location.now = () => now;
    location.accuracy = 300;
    service.dispose();
    service = ProviderLocationService(api, now: () => now);
    service.start(shouldUpload: () => true);
    await tester.pump();
    expect(api.uploads.length, 1);
    now = now.add(ProviderLocationService.checkInterval);
    location.positions.add(location.sample(lat: 10.801, precision: 80));
    await tester.pump();
    expect(api.uploads.length, 2);
    expect(service.error, isNull);
    service.stop();
  });

  testWidgets('Đang làm đơn tự gửi GPS mỗi 5 giây', (tester) async {
    var now = DateTime.now();
    location.now = () => now;
    service.dispose();
    service = ProviderLocationService(api, now: () => now);
    service.setWorking(true);
    expect(service.updateInterval, const Duration(seconds: 5));
    expect(service.streamSettings.distanceFilter, 5);
    service.start(shouldUpload: () => true);
    await tester.pump();
    now = now.add(ProviderLocationService.workingCheckInterval);
    location.latitude = 10.802;
    await tester.pump(ProviderLocationService.workingCheckInterval);
    expect(api.uploads.length, 2);
    expect(api.payload!['latitude'], 10.802);
    service.stop();
  });

  testWidgets('Đổi từ nhận việc sang bận áp dụng lại luồng GPS nhanh', (
    tester,
  ) async {
    service.start(shouldUpload: () => true);
    await tester.pump();
    expect(location.streamSettings!.distanceFilter, 25);
    service.setWorking(true);
    await tester.pump();
    expect(location.subscriptions, 2);
    expect(location.streamSettings!.distanceFilter, 5);
    service.stop();
  });

  testWidgets('Mất luồng GPS tự kết nối lại sau 30 giây', (tester) async {
    var now = DateTime.now();
    location.now = () => now;
    service.dispose();
    service = ProviderLocationService(api, now: () => now);
    service.start(shouldUpload: () => true);
    await tester.pump();
    location.positions.addError(StateError('Mất tín hiệu thử nghiệm'));
    await tester.pump();
    expect(service.error, isNotNull);
    now = now.add(const Duration(seconds: 30));
    await tester.pump(const Duration(seconds: 30));
    expect(location.subscriptions, 2);
    expect(location.reads, 2);
    expect(service.error, isNull);
    service.stop();
  });
}
