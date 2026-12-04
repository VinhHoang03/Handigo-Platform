import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/utils/media_url.dart';
import '../../../shared/widgets/account_overview_widgets.dart';
import '../../../shared/widgets/app_states.dart';
import '../domain/account_models.dart';
import 'account_screens.dart';

final complaintsAgainstMeProvider = FutureProvider.autoDispose(
  (ref) => ref.watch(accountRepositoryProvider).complaintsAgainstMe(),
);

const _statusNames = {
  'pending': 'Chờ xử lý',
  'under_review': 'Đang xem xét',
  'evidence_requested': 'Chờ bổ sung bằng chứng',
  'confirmed': 'Đã xác nhận',
  'rejected': 'Đã từ chối',
  'resolved': 'Đã giải quyết',
};

const _penaltyNames = {
  'WARNING': 'Cảnh cáo',
  'TEMPORARY_SUSPEND': 'Tạm khóa tài khoản',
  'PERMANENT_BAN': 'Khóa vĩnh viễn',
  'RESTRICT_FEATURE': 'Hạn chế tính năng',
  'RESTRICT_ORDER_RECEIVING': 'Hạn chế nhận đơn',
  'RESTRICT_CHAT': 'Hạn chế trò chuyện',
  'RESTRICT_VOUCHER': 'Hạn chế voucher',
};

class ProviderComplaintsScreen extends ConsumerWidget {
  const ProviderComplaintsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => AccountDetailScaffold(
    title: 'Khiếu nại về tôi',
    actions: [
      IconButton(
        tooltip: 'Tải lại',
        onPressed: () => ref.invalidate(complaintsAgainstMeProvider),
        icon: const Icon(Icons.refresh),
      ),
    ],
    child: ref
        .watch(complaintsAgainstMeProvider)
        .when(
          loading: () => const AppLoading(),
          error: (_, _) => AppMessage(
            message: 'Không thể tải khiếu nại.',
            onRetry: () => ref.invalidate(complaintsAgainstMeProvider),
          ),
          data: (page) => page.items.isEmpty
              ? const AppMessage(message: 'Không có khiếu nại nào về bạn.')
              : ListView.separated(
                  padding: const EdgeInsets.all(12),
                  itemCount: page.items.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (_, index) =>
                      ComplaintAgainstMeCard(item: page.items[index]),
                ),
        ),
  );
}

class ComplaintAgainstMeCard extends ConsumerWidget {
  const ComplaintAgainstMeCard({super.key, required this.item});
  final ComplaintAgainstMe item;

  Future<void> _respond(BuildContext context, WidgetRef ref) async {
    final sent = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => _ResponseSheet(complaintId: item.id),
    );
    if (sent != true) return;
    ref.invalidate(complaintsAgainstMeProvider);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã gửi phản hồi khiếu nại.')),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final due = item.responseDueAt;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              item.title,
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              [
                _statusNames[item.status] ?? item.status,
                if (item.orderCode != null) 'Đơn ${item.orderCode}',
              ].join(' · '),
              style: theme.textTheme.labelMedium,
            ),
            const SizedBox(height: 8),
            Text(item.description),
            if (item.evidenceUrls.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final url in item.evidenceUrls)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: Image.network(
                        usableMediaUrl(url) ?? url,
                        width: 72,
                        height: 72,
                        fit: BoxFit.cover,
                        errorBuilder: (_, _, _) =>
                            const Icon(Icons.broken_image_outlined),
                      ),
                    ),
                ],
              ),
            ],
            if (item.penaltyType != null) ...[
              const SizedBox(height: 8),
              Text(
                'Hình thức xử lý: ${_penaltyNames[item.penaltyType] ?? item.penaltyType}',
                style: TextStyle(color: theme.colorScheme.error),
              ),
            ],
            const SizedBox(height: 8),
            if (item.responseNote != null)
              Text('Phản hồi của bạn: ${item.responseNote}')
            else if (item.canRespond) ...[
              if (due != null)
                Text(
                  'Hạn phản hồi: ${DateFormat('HH:mm dd/MM/yyyy').format(due)}',
                  style: TextStyle(color: theme.colorScheme.error),
                ),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: () => _respond(context, ref),
                child: const Text('Phản hồi'),
              ),
            ] else
              const Text('Không còn nhận phản hồi cho khiếu nại này.'),
          ],
        ),
      ),
    );
  }
}

class _ResponseSheet extends ConsumerStatefulWidget {
  const _ResponseSheet({required this.complaintId});
  final String complaintId;

  @override
  ConsumerState<_ResponseSheet> createState() => _ResponseSheetState();
}

class _ResponseSheetState extends ConsumerState<_ResponseSheet> {
  final _note = TextEditingController();
  final List<XFile> _images = [];
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _pick() async {
    final file = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      imageQuality: 85,
    );
    if (file == null || !mounted) return;
    if (await file.length() > 5 * 1024 * 1024) {
      if (mounted) setState(() => _error = 'Mỗi ảnh không được vượt quá 5 MB.');
      return;
    }
    if (mounted) setState(() => _images.add(file));
  }

  Future<void> _submit() async {
    final note = _note.text.trim();
    if (note.length < 10) {
      setState(() => _error = 'Nội dung phản hồi cần ít nhất 10 ký tự.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final repository = ref.read(accountRepositoryProvider);
      final urls = <String>[];
      for (final image in _images) {
        urls.add(await repository.uploadCaseImage(image));
      }
      await repository.respondToComplaint(widget.complaintId, note, urls);
      if (mounted) Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = error is ApiException
            ? error.message
            : 'Không thể gửi phản hồi.';
      });
    }
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    padding: EdgeInsets.fromLTRB(
      16,
      0,
      16,
      16 + MediaQuery.viewInsetsOf(context).bottom,
    ),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: _note,
          enabled: !_busy,
          maxLength: 3000,
          minLines: 3,
          maxLines: 6,
          decoration: const InputDecoration(labelText: 'Nội dung phản hồi'),
        ),
        OutlinedButton.icon(
          onPressed: _busy || _images.length >= 10 ? null : _pick,
          icon: const Icon(Icons.add_photo_alternate_outlined),
          label: Text('Thêm ảnh bằng chứng (${_images.length}/10)'),
        ),
        if (_error != null)
          Text(
            _error!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        const SizedBox(height: 8),
        FilledButton(
          onPressed: _busy ? null : _submit,
          child: Text(_busy ? 'Đang gửi…' : 'Gửi phản hồi (chỉ một lần)'),
        ),
      ],
    ),
  );
}
