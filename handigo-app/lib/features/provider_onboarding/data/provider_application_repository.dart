import 'package:image_picker/image_picker.dart';
import '../../../core/network/api_client.dart';
import '../domain/provider_application_models.dart';

class ProviderApplicationRepository {
  const ProviderApplicationRepository(this._api);
  final ApiClient _api;
  Future<ProviderApplication?> mine() async {
    final data = (await _api.request(
      '/provider-applications/me',
      authenticated: true,
    ))['data'];
    if (data is! Map) return null;
    final application = Map<String, dynamic>.from(data);
    final identity = application['identityDocument'];
    final id = application['_id'] ?? application['id'];
    if (id is String &&
        identity is Map &&
        identity['documentNumber'] == null &&
        (application['status'] == 'draft' ||
            application['status'] == 'rejected')) {
      final numbers =
          (await _api.request(
                '/provider-applications/$id/edit-numbers',
                authenticated: true,
              ))['data']
              as Map;
      application['identityDocument'] = {
        ...identity,
        'documentNumber': numbers['documentNumber'],
      };
    }
    return ProviderApplication.fromJson(application);
  }

  Future<ProviderApplication> saveDraft(Map<String, dynamic> payload) async =>
      _parse(
        await _api.request(
          '/provider-applications/me/draft',
          method: 'PATCH',
          data: payload,
          authenticated: true,
        ),
      );
  Future<void> deleteDraft() async {
    await _api.request(
      '/provider-applications/me/draft',
      method: 'DELETE',
      authenticated: true,
    );
  }

  Future<ProviderApplication> submit(Map<String, dynamic> payload) async =>
      _parse(
        await _api.request(
          '/provider-applications',
          method: 'POST',
          data: payload,
          authenticated: true,
        ),
      );
  Future<ProviderApplication> resubmit(
    String id,
    Map<String, dynamic> payload,
  ) async => _parse(
    await _api.request(
      '/provider-applications/$id/resubmit',
      method: 'PATCH',
      data: payload,
      authenticated: true,
    ),
  );
  Future<String> uploadAsset(
    XFile file, {
    required String purpose,
    required String documentKind,
  }) => _api.uploadProviderApplicationAsset(
    file,
    purpose: purpose,
    documentKind: documentKind,
  );
  Future<ProviderAssetUploadResult> uploadIdentityAsset(
    XFile file, {
    required String documentKind,
    void Function(int sent, int total)? onSendProgress,
  }) => _api.uploadProviderApplicationAssetResult(
    file,
    purpose: 'identity',
    documentKind: documentKind,
    onSendProgress: onSendProgress,
  );
  Future<ProviderAssetUploadResult> uploadCertificateAsset(XFile file) =>
      _api.uploadProviderApplicationAssetResult(
        file,
        purpose: 'certificate',
        documentKind: 'certificate',
      );
  ProviderApplication _parse(Map<String, dynamic> response) =>
      ProviderApplication.fromJson(
        Map<String, dynamic>.from(response['data'] as Map),
      );
}
