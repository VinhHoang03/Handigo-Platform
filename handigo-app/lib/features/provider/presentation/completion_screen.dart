import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/network/api_exception.dart';
import '../../orders/domain/order_summary.dart';
import 'provider_screens.dart';

class CompletionScreen extends ConsumerStatefulWidget {
  const CompletionScreen({required this.orderId, this.quotation, super.key});
  final String orderId;
  final RepairQuotation? quotation;
  @override
  ConsumerState<CompletionScreen> createState() => _CompletionScreenState();
}

class _CompletionScreenState extends ConsumerState<CompletionScreen> {
  final note = TextEditingController();
  final files = <XFile, Uint8List>{};
  final uploaded = <String, String>{};
  bool busy = false;
  bool picking = false;
  String? error;

  @override
  void dispose() {
    note.dispose();
    super.dispose();
  }

  Future<void> pick(ImageSource source) async {
    if (busy || picking || files.length >= 5) return;
    setState(() => picking = true);
    try {
      final file = await ImagePicker().pickImage(
        source: source,
        imageQuality: 80,
      );
      if (file == null || !mounted) return;
      if (await file.length() > 5 * 1024 * 1024) {
        if (mounted) {
          setState(() => error = 'Mỗi ảnh không được vượt quá 5 MB.');
        }
        return;
      }
      final bytes = await file.readAsBytes();
      if (!mounted) return;
      setState(() {
        files[file] = bytes;
        error = null;
      });
    } catch (_) {
      if (mounted) setState(() => error = 'Chưa thể mở ảnh. Vui lòng thử lại.');
    } finally {
      if (mounted) setState(() => picking = false);
    }
  }

  Future<void> complete() async {
    if (busy || picking || files.isEmpty) return;
    FocusScope.of(context).unfocus();
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final repository = ref.read(providerRepositoryProvider);
      for (final file in files.keys) {
        if (!uploaded.containsKey(file.path)) {
          uploaded[file.path] = await repository.uploadEvidence(file);
        }
      }
      await repository.completeOrder(
        widget.orderId,
        files.keys.map((file) => uploaded[file.path]!).toList(),
        note.text,
        quotation: widget.quotation,
      );
      if (mounted && ModalRoute.of(context)?.isCurrent == true) {
        Navigator.pop(context, true);
      }
    } catch (failure) {
      if (mounted) {
        setState(
          () => error = failure is ApiException
              ? failure.message
              : 'Chưa thể hoàn thành. Ảnh và ghi chú được giữ lại để thử lại.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _removePhoto(XFile file) {
    setState(() {
      files.remove(file);
      if (!files.keys.any((selected) => selected.path == file.path)) {
        uploaded.remove(file.path);
      }
      error = null;
    });
  }

  void _openPhoto(Uint8List bytes, int number) {
    showDialog<void>(
      context: context,
      useSafeArea: false,
      builder: (context) => Dialog.fullscreen(
        child: Scaffold(
          appBar: AppBar(
            leading: IconButton(
              onPressed: () => Navigator.pop(context),
              tooltip: 'Đóng ảnh',
              icon: const Icon(Icons.close),
            ),
            title: Text('Ảnh nghiệm thu $number'),
          ),
          body: SafeArea(
            top: false,
            child: InteractiveViewer(
              minScale: 1,
              maxScale: 4,
              child: SizedBox.expand(
                child: Image.memory(
                  bytes,
                  fit: BoxFit.contain,
                  semanticLabel: 'Ảnh nghiệm thu $number',
                  errorBuilder: (_, _, _) =>
                      const Center(child: Text('Không thể hiển thị ảnh.')),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _photoTile(XFile file, Uint8List bytes, int number) {
    final scheme = Theme.of(context).colorScheme;
    final canEdit = !busy && !picking;
    return Material(
      key: ObjectKey(file),
      color: scheme.surfaceContainerLow,
      borderRadius: BorderRadius.circular(12),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Image.memory(
            bytes,
            fit: BoxFit.cover,
            cacheWidth: 320,
            excludeFromSemantics: true,
            errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined),
          ),
          Material(
            type: MaterialType.transparency,
            child: Tooltip(
              message: 'Xem ảnh $number',
              child: InkWell(
                onTap: canEdit ? () => _openPhoto(bytes, number) : null,
              ),
            ),
          ),
          Positioned(
            top: 4,
            right: 4,
            child: IconButton.filledTonal(
              tooltip: 'Xóa ảnh $number',
              onPressed: canEdit ? () => _removePhoto(file) : null,
              style: IconButton.styleFrom(
                backgroundColor: scheme.surfaceContainerLowest,
                foregroundColor: scheme.onSurface,
              ),
              icon: const Icon(Icons.close, size: 20),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final canPick = !busy && !picking && files.length < 5;
    final photos = files.entries.toList();
    return Scaffold(
      appBar: AppBar(title: const Text('Hoàn tất & nghiệm thu')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          Card(
            margin: EdgeInsets.zero,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(
                          'Ảnh bằng chứng',
                          style: theme.textTheme.titleMedium,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        '${files.length}/5',
                        style: theme.textTheme.labelLarge?.copyWith(
                          color: scheme.primary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Chọn từ 1 đến 5 ảnh, mỗi ảnh tối đa 5 MB.',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (photos.isEmpty)
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(
                        vertical: 20,
                        horizontal: 12,
                      ),
                      decoration: BoxDecoration(
                        color: scheme.surfaceContainerLow,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Column(
                        children: [
                          Icon(
                            Icons.add_photo_alternate_outlined,
                            color: scheme.primary,
                          ),
                          const SizedBox(height: 8),
                          const Text(
                            'Chưa có ảnh bằng chứng',
                            textAlign: TextAlign.center,
                          ),
                        ],
                      ),
                    )
                  else
                    GridView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      padding: EdgeInsets.zero,
                      gridDelegate:
                          const SliverGridDelegateWithMaxCrossAxisExtent(
                            maxCrossAxisExtent: 160,
                            mainAxisSpacing: 8,
                            crossAxisSpacing: 8,
                            childAspectRatio: 1.2,
                          ),
                      itemCount: photos.length,
                      itemBuilder: (context, index) => _photoTile(
                        photos[index].key,
                        photos[index].value,
                        index + 1,
                      ),
                    ),
                  if (photos.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text(
                      'Chạm vào ảnh để xem lớn.',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      OutlinedButton.icon(
                        onPressed: canPick
                            ? () => pick(ImageSource.gallery)
                            : null,
                        icon: const Icon(Icons.photo_library_outlined),
                        label: const Text('Thư viện'),
                      ),
                      OutlinedButton.icon(
                        onPressed: canPick
                            ? () => pick(ImageSource.camera)
                            : null,
                        icon: const Icon(Icons.camera_alt_outlined),
                        label: const Text('Chụp ảnh'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Text('Ghi chú nghiệm thu', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          TextField(
            controller: note,
            enabled: !busy,
            maxLength: 1000,
            minLines: 3,
            maxLines: 6,
            decoration: const InputDecoration(labelText: 'Ghi chú (tùy chọn)'),
          ),
          if (widget.quotation != null)
            Text(
              'Nghiệm thu theo báo giá phiên bản ${widget.quotation!.revision}. Nếu báo giá thay đổi, vui lòng quay lại và rà soát trước khi gửi.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
        ],
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          color: scheme.surfaceContainerLowest,
          border: Border(
            top: BorderSide(color: scheme.outlineVariant.withValues(alpha: .3)),
          ),
        ),
        child: SafeArea(
          top: false,
          minimum: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (error != null) ...[
                Semantics(
                  liveRegion: true,
                  child: Text(
                    error!,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: scheme.error,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
              ],
              if (busy) const LinearProgressIndicator(),
              FilledButton(
                onPressed: busy || picking || files.isEmpty ? null : complete,
                child: Text(
                  busy ? 'Đang tải ảnh và gửi…' : 'Xác nhận hoàn thành',
                  textAlign: TextAlign.center,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
