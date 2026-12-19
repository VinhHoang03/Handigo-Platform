import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../shared/widgets/app_feedback.dart';
import '../../../core/network/api_exception.dart';
import '../../orders/domain/order_summary.dart';
import 'provider_screens.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'quotation_voice_sheet.dart';

class QuotationEditorScreen extends ConsumerStatefulWidget {
  const QuotationEditorScreen({
    required this.order,
    this.quotation,
    this.embedded = false,
    this.onSaved,
    this.onBusyChanged,
    this.onCancel,
    super.key,
  });
  final bool embedded;
  final Future<void> Function()? onSaved;
  final ValueChanged<bool>? onBusyChanged;
  final VoidCallback? onCancel;
  final OrderDetail order;
  final RepairQuotation? quotation;

  @override
  ConsumerState<QuotationEditorScreen> createState() =>
      _QuotationEditorScreenState();
}

class _QuotationEditorScreenState extends ConsumerState<QuotationEditorScreen> {
  final form = GlobalKey<FormState>();
  late final _initialQuotation = widget.quotation;
  late final note = TextEditingController(
    text: _initialQuotation?.inspectionNote,
  );
  late final recommendation = TextEditingController(
    text: _initialQuotation?.recommendation,
  );
  late final duration = TextEditingController(
    text:
        '${_initialQuotation?.estimatedDurationMinutes ?? widget.order.durationMinutes ?? 60}',
  );
  late final discount = TextEditingController(
    text: '${_initialQuotation?.discountAmount ?? 0}',
  );
  late final List<_ItemDraft> items =
      _initialQuotation?.items.map(_ItemDraft.fromItem).toList() ?? [];
  bool busy = false;
  int _revision = 0;
  String? error;
  bool _messageIsError = true;

  Future<void> scan() async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
      _messageIsError = true;
    });
    widget.onBusyChanged?.call(true);
    try {
      final file = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
      );
      if (file == null || !mounted) return;
      final scanned = await ref
          .read(providerRepositoryProvider)
          .scanQuotation(widget.order.id, file);
      if (!mounted) return;
      setState(() {
        if (items.length == 1 && items.first.title.text.trim().isEmpty) {
          items.removeLast().dispose();
        }
        items.addAll(scanned.take(100 - items.length).map(_ItemDraft.fromItem));
        _revision++;
        _messageIsError = false;
        error =
            'Đã đọc ảnh. Vui lòng kiểm tra từng hạng mục và đơn giá trước khi lưu.';
      });
    } catch (failure) {
      if (mounted) {
        setState(
          () => error = failure is ApiException
              ? failure.message
              : 'Chưa thể đọc ảnh. Bạn vẫn có thể nhập báo giá thủ công.',
        );
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
        widget.onBusyChanged?.call(false);
      }
    }
  }

  @override
  void dispose() {
    for (final controller in [note, recommendation, duration, discount]) {
      controller.dispose();
    }
    for (final item in items) {
      item.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (busy || !form.currentState!.validate()) return;
    _messageIsError = true;
    if (items.isEmpty) {
      setState(() => error = 'Vui lòng thêm ít nhất một hạng mục báo giá.');
      return;
    }
    if (items.any(
      (item) =>
          item.title.text.trim().isEmpty ||
          item.title.text.trim().length > 200 ||
          !_quotationItemTypes.containsKey(item.type) ||
          _integer(item.quantity.text, 1, 1000) != null ||
          _amount(item.price.text) != null,
    )) {
      setState(
        () => error =
            'Có hạng mục chưa hợp lệ. Chạm vào hạng mục để kiểm tra tên, số lượng và đơn giá.',
      );
      return;
    }
    final subtotal = items.fold<double>(
      0,
      (sum, item) =>
          sum + double.parse(item.price.text) * int.parse(item.quantity.text),
    );
    if (double.parse(discount.text) > subtotal) {
      setState(() => error = 'Giảm giá không được lớn hơn tổng các hạng mục.');
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    widget.onBusyChanged?.call(true);
    final onSaved = widget.onSaved;
    final embedded = widget.embedded;
    try {
      await ref.read(providerRepositoryProvider).saveQuotation(
        widget.order.id,
        {
          'items': items
              .map(
                (item) => {
                  ...item.original,
                  'title': item.title.text.trim(),
                  'quantity': int.parse(item.quantity.text),
                  'unitPrice': double.parse(item.price.text),
                  'itemType': item.type,
                },
              )
              .toList(),
          'estimatedDurationMinutes': int.parse(duration.text),
          'discountAmount': double.parse(discount.text),
          'inspectionNote': note.text.trim(),
          'recommendation': recommendation.text.trim(),
        },
        current: _initialQuotation,
      );
      if (embedded) {
        await onSaved?.call();
      } else if (mounted) {
        Navigator.pop(context, true);
      }
    } catch (failure) {
      if (mounted) {
        setState(
          () => error = failure is ApiException
              ? failure.message
              : 'Chưa thể lưu báo giá. Dữ liệu đã nhập được giữ lại.',
        );
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
        widget.onBusyChanged?.call(false);
      }
    }
  }

  Future<void> _voice() async {
    if (busy) return;
    final instruction = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => const QuotationVoiceSheet(),
    );
    if (!mounted || instruction == null || instruction.trim().isEmpty) return;
    setState(() {
      busy = true;
      error = null;
      _messageIsError = true;
    });
    widget.onBusyChanged?.call(true);
    final revision = _revision;
    try {
      final reply = await ref.read(providerRepositoryProvider).assistQuotation(
        widget.order.id,
        {
          'instruction': instruction.trim(),
          'revision': revision,
          'items': [
            for (var i = 0; i < items.length; i++)
              {
                'rowId': 'row-$i',
                'title': items[i].title.text.trim(),
                'description': items[i].original['description'] ?? '',
                'note': items[i].original['note'] ?? '',
                'itemType': items[i].type,
                'quantity': int.tryParse(items[i].quantity.text) ?? 1,
                'unitPrice': double.tryParse(items[i].price.text) ?? 0,
              },
          ],
          'inspectionNote': note.text,
          'recommendation': recommendation.text,
        },
      );
      if (!mounted) return;
      if (reply['revision'] != revision || revision != _revision) {
        throw const FormatException(
          'Báo giá đã thay đổi. Vui lòng thử lại để AI xử lý dữ liệu mới.',
        );
      }
      final next = [
        for (final item in items)
          <String, dynamic>{
            ...item.original,
            'title': item.title.text,
            'quantity': int.parse(item.quantity.text),
            'unitPrice': double.parse(item.price.text),
            'itemType': item.type,
          },
      ];
      for (final update
          in (reply['updates'] as List? ?? const []).whereType<Map>()) {
        final fields = Map<String, dynamic>.from(update['fields'] as Map);
        if (update['rowId'] == null) {
          next.add({
            'title': '',
            'quantity': 1,
            'unitPrice': 0,
            'itemType': 'material',
            ...fields,
          });
        } else {
          final index = int.tryParse(
            update['rowId'].toString().replaceFirst('row-', ''),
          );
          if (index == null || index < 0 || index >= items.length) {
            throw const FormatException('AI trả về hạng mục không hợp lệ.');
          }
          next[index] = {...next[index], ...fields};
        }
      }
      if (next.length > 100) {
        throw const FormatException('Báo giá tối đa 100 hạng mục.');
      }
      final drafts = next
          .map((item) => _ItemDraft.fromItem(QuotationItem.fromJson(item)))
          .toList();
      setState(() {
        for (final item in items) {
          item.dispose();
        }
        items
          ..clear()
          ..addAll(drafts);
        if (reply['inspectionNote'] is String) {
          note.text = reply['inspectionNote'] as String;
        }
        if (reply['recommendation'] is String) {
          recommendation.text = reply['recommendation'] as String;
        }
        _revision++;
        _messageIsError = false;
        error = [
          reply['message'] ?? 'Đã điền vào báo giá.',
          ...?reply['warnings'] as List?,
          'Kiểm tra các hạng mục và đơn giá trước khi lưu.',
        ].join('\n');
      });
    } catch (failure) {
      if (mounted) {
        setState(
          () => error = failure is ApiException
              ? failure.message
              : failure is FormatException
              ? failure.message
              : 'Chưa thể điền báo giá bằng AI. Dữ liệu hiện tại được giữ lại.',
        );
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
        widget.onBusyChanged?.call(false);
      }
    }
  }

  Future<void> _editItem([int? index]) async {
    if (busy || (index == null && items.length >= 100)) return;
    final source = index == null ? null : items[index];
    final draft = source == null
        ? _ItemDraft()
        : _ItemDraft(
            name: source.title.text,
            count: int.parse(source.quantity.text),
            amount: double.parse(source.price.text),
            type: source.type,
            original: source.original,
          );
    final drafts = [draft];
    final itemCount = TextEditingController(text: '1');
    final scrollController = ScrollController();
    var visibleCount = 1;
    final maximumCount = 100 - items.length;
    final key = GlobalKey<FormState>();
    final repository = ref.read(providerRepositoryProvider);
    final orderId = widget.order.id;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final surface = scheme.surfaceContainerLowest;
    final dividerColor = scheme.onSurface.withValues(alpha: .12);
    final inputBorder = OutlineInputBorder(
      borderRadius: BorderRadius.circular(10),
      borderSide: BorderSide(color: scheme.onSurface.withValues(alpha: .28)),
    );
    final accepted = await AppBottomSheet.show<bool>(
      context,
      backgroundColor: surface,
      builder: (context) => Theme(
        data: theme.copyWith(
          dividerTheme: theme.dividerTheme.copyWith(color: dividerColor),
          inputDecorationTheme: theme.inputDecorationTheme.copyWith(
            fillColor: surface,
            enabledBorder: inputBorder,
            border: inputBorder,
          ),
        ),
        child: StatefulBuilder(
          builder: (context, update) {
            void setCount(int count) => update(() {
              while (drafts.length < count) {
                drafts.add(_ItemDraft());
              }
              visibleCount = count;
            });

            void stepCount(int count) {
              itemCount.text = '$count';
              setCount(count);
            }

            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.viewInsetsOf(context).bottom,
              ),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxHeight: MediaQuery.sizeOf(context).height * .82,
                ),
                child: Form(
                  key: key,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              index == null
                                  ? 'Thêm hạng mục báo giá'
                                  : 'Chỉnh sửa hạng mục',
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                          ),
                          IconButton(
                            tooltip: 'Đóng form hạng mục',
                            onPressed: () => Navigator.pop(context, false),
                            icon: const Icon(Icons.close_rounded),
                          ),
                        ],
                      ),
                      const Divider(height: 16),
                      Flexible(
                        child: _itemSheetScroll(
                          context,
                          scrollController,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              if (index == null) ...[
                                _stepper(
                                  context,
                                  decreaseLabel: 'Giảm số hạng mục',
                                  increaseLabel: 'Tăng số hạng mục',
                                  onDecrease: visibleCount > 1
                                      ? () => stepCount(visibleCount - 1)
                                      : null,
                                  onIncrease: visibleCount < maximumCount
                                      ? () => stepCount(visibleCount + 1)
                                      : null,
                                  child: TextFormField(
                                    controller: itemCount,
                                    keyboardType: TextInputType.number,
                                    textAlign: TextAlign.center,
                                    textInputAction: TextInputAction.next,
                                    inputFormatters: [
                                      FilteringTextInputFormatter.digitsOnly,
                                      LengthLimitingTextInputFormatter(3),
                                    ],
                                    decoration: const InputDecoration(
                                      labelText: 'Số hạng mục báo giá',
                                    ),
                                    validator: (value) =>
                                        _integer(value, 1, maximumCount),
                                    autovalidateMode:
                                        AutovalidateMode.onUserInteraction,
                                    onChanged: (value) {
                                      final count = int.tryParse(value);
                                      if (count == null ||
                                          count < 1 ||
                                          count > maximumCount) {
                                        return;
                                      }
                                      setCount(count);
                                    },
                                  ),
                                ),
                                const Divider(height: 26),
                              ],
                              for (var i = 0; i < visibleCount; i++) ...[
                                if (visibleCount > 1) ...[
                                  Text(
                                    'Hạng mục ${i + 1}',
                                    style: theme.textTheme.titleSmall?.copyWith(
                                      color: scheme.primary,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                ],
                                KeyedSubtree(
                                  key: ObjectKey(drafts[i]),
                                  child: _itemFields(
                                    context,
                                    drafts[i],
                                    update,
                                    (query) => repository.quotationHistory(
                                      orderId,
                                      query,
                                    ),
                                  ),
                                ),
                                if (i < visibleCount - 1) ...[
                                  const Divider(height: 28),
                                ],
                              ],
                            ],
                          ),
                        ),
                      ),
                      const Divider(height: 12),
                      const SizedBox(height: 4),
                      FilledButton(
                        onPressed: () {
                          if (key.currentState!.validate()) {
                            Navigator.pop(context, true);
                          }
                        },
                        child: Text(
                          visibleCount == 1
                              ? 'Xác nhận hạng mục'
                              : 'Xác nhận $visibleCount hạng mục',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
    // Chờ sheet kết thúc hiệu ứng đóng trước khi giải phóng các ô nhập.
    await Future<void>.delayed(const Duration(milliseconds: 300));
    itemCount.dispose();
    scrollController.dispose();
    if (!mounted || accepted != true) {
      for (final entry in drafts) {
        entry.dispose();
      }
      return;
    }
    for (final entry in drafts.skip(visibleCount)) {
      entry.dispose();
    }
    setState(() {
      if (index == null) {
        items.addAll(drafts.take(visibleCount));
      } else {
        items[index] = draft;
        source!.dispose();
      }
      _revision++;
    });
  }

  Widget _itemSheetScroll(
    BuildContext context,
    ScrollController controller, {
    required Widget child,
  }) => ScrollConfiguration(
    behavior: ScrollConfiguration.of(context).copyWith(scrollbars: false),
    child: RawScrollbar(
      controller: controller,
      thumbVisibility: true,
      thickness: 3,
      radius: const Radius.circular(8),
      crossAxisMargin: 2,
      mainAxisMargin: 8,
      thumbColor: Theme.of(context).colorScheme.primary.withValues(alpha: .48),
      child: SingleChildScrollView(
        controller: controller,
        primary: false,
        padding: const EdgeInsetsDirectional.fromSTEB(0, 8, 10, 8),
        child: child,
      ),
    ),
  );

  Widget _stepper(
    BuildContext context, {
    required String decreaseLabel,
    required String increaseLabel,
    required VoidCallback? onDecrease,
    required VoidCallback? onIncrease,
    required Widget child,
  }) {
    final scheme = Theme.of(context).colorScheme;
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(10),
    );
    final style = IconButton.styleFrom(
      minimumSize: const Size(48, 52),
      foregroundColor: scheme.primary,
      side: BorderSide(color: scheme.onSurface.withValues(alpha: .22)),
      shape: shape,
    );
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        IconButton.outlined(
          tooltip: decreaseLabel,
          style: style,
          onPressed: onDecrease,
          icon: const Icon(Icons.remove_rounded),
        ),
        const SizedBox(width: 4),
        Expanded(child: child),
        const SizedBox(width: 4),
        IconButton.outlined(
          tooltip: increaseLabel,
          style: style.copyWith(
            backgroundColor: WidgetStateProperty.resolveWith(
              (states) => states.contains(WidgetState.disabled)
                  ? Colors.transparent
                  : scheme.primary.withValues(alpha: .06),
            ),
          ),
          onPressed: onIncrease,
          icon: const Icon(Icons.add_rounded),
        ),
      ],
    );
  }

  Widget _itemFields(
    BuildContext context,
    _ItemDraft draft,
    StateSetter update,
    Future<List<QuotationItem>> Function(String) search,
  ) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final count = int.tryParse(draft.quantity.text) ?? 0;
    final quantity = _stepper(
      context,
      decreaseLabel: 'Giảm số lượng',
      increaseLabel: 'Tăng số lượng',
      onDecrease: count <= 1
          ? null
          : () => update(() {
              draft.quantity.text = '${(count - 1).clamp(1, 1000)}';
            }),
      onIncrease: count >= 1000
          ? null
          : () => update(() {
              draft.quantity.text = '${count + 1}';
            }),
      child: TextFormField(
        controller: draft.quantity,
        keyboardType: TextInputType.number,
        textInputAction: TextInputAction.next,
        textAlign: TextAlign.center,
        inputFormatters: [
          FilteringTextInputFormatter.digitsOnly,
          LengthLimitingTextInputFormatter(4),
        ],
        decoration: const InputDecoration(
          labelText: 'Số lượng',
          contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 14),
        ),
        onChanged: (_) => update(() {}),
        validator: (value) => _integer(value, 1, 1000),
      ),
    );
    final price = TextFormField(
      controller: draft.price,
      keyboardType: const TextInputType.numberWithOptions(decimal: true),
      decoration: const InputDecoration(labelText: 'Đơn giá (đ)'),
      onChanged: (_) => update(() {}),
      validator: _amount,
    );
    final amount = double.tryParse(draft.price.text);
    final total =
        count >= 1 && count <= 1000 && _amount(draft.price.text) == null
        ? _money(count * amount!)
        : '—';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _QuotationHistoryField(
          controller: draft.title,
          search: search,
          onSelected: (item) => update(() {
            draft.title.text = item.title;
            draft.price.text = _priceText(item.unitPrice);
            draft.type = _quotationItemTypes.containsKey(item.itemType)
                ? item.itemType
                : 'other';
            draft.original = {
              ...draft.original,
              'description': item.description ?? '',
            };
          }),
        ),
        const SizedBox(height: 10),
        DropdownButtonFormField<String>(
          key: ValueKey(draft.type),
          initialValue: draft.type,
          isExpanded: true,
          dropdownColor: scheme.surfaceContainerLowest,
          decoration: const InputDecoration(labelText: 'Loại hạng mục'),
          items: [
            for (final entry in _quotationItemTypes.entries)
              DropdownMenuItem(value: entry.key, child: Text(entry.value)),
          ],
          onChanged: (value) => update(() => draft.type = value!),
        ),
        const SizedBox(height: 12),
        LayoutBuilder(
          builder: (context, constraints) {
            final useColumns =
                constraints.maxWidth >= 330 &&
                MediaQuery.textScalerOf(context).scale(14) <= 17;
            if (useColumns) {
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(width: 182, child: quantity),
                  const SizedBox(width: 12),
                  Expanded(child: price),
                ],
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [quantity, const SizedBox(height: 10), price],
            );
          },
        ),
        const SizedBox(height: 10),
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(
            children: [
              Expanded(
                child: Text('Thành tiền', style: theme.textTheme.labelLarge),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  total,
                  textAlign: TextAlign.end,
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: scheme.primary,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _itemCard(int index) {
    final item = items[index];
    final quantity = int.tryParse(item.quantity.text) ?? 1;
    final price = double.tryParse(item.price.text) ?? 0;
    final scheme = Theme.of(context).colorScheme;
    return Material(
      key: ObjectKey(item),
      color: scheme.surfaceContainerLowest,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: scheme.onSurface.withValues(alpha: .14)),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: busy ? null : () => _editItem(index),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 4, 10),
          child: Row(
            children: [
              Expanded(
                child: QuotationItemDetails(
                  title: item.title.text,
                  itemType: item.type,
                  quantity: quantity,
                  unitPrice: price,
                ),
              ),
              IconButton(
                tooltip: 'Xóa hạng mục',
                onPressed: busy
                    ? null
                    : () {
                        setState(() {
                          items.removeAt(index);
                          _revision++;
                        });
                        item.dispose();
                      },
                icon: Icon(Icons.delete_outline, color: scheme.error, size: 20),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final subtotal = items.fold<double>(
      0,
      (sum, item) =>
          sum +
          (int.tryParse(item.quantity.text) ?? 0) *
              (double.tryParse(item.price.text) ?? 0),
    );
    final total = (subtotal - (double.tryParse(discount.text) ?? 0)).clamp(
      0,
      double.infinity,
    );
    final content = Form(
      key: form,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(
                Icons.format_list_bulleted_rounded,
                color: Theme.of(context).colorScheme.primary,
                size: 20,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Hạng mục báo giá (${items.length})',
                  style: Theme.of(context).textTheme.titleSmall,
                ),
              ),
              IconButton(
                tooltip: 'Quét ảnh bằng AI',
                onPressed: busy || items.length >= 100 ? null : scan,
                icon: const Icon(Icons.add_photo_alternate_outlined),
              ),
              IconButton(
                tooltip: 'Nhập báo giá bằng giọng nói AI',
                onPressed: busy ? null : _voice,
                icon: const Icon(Icons.mic_none_rounded),
              ),
            ],
          ),
          if (busy)
            const Padding(
              padding: EdgeInsets.all(12),
              child: Center(child: CircularProgressIndicator()),
            ),
          if (error != null)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text(
                error!,
                style: _messageIsError
                    ? TextStyle(color: Theme.of(context).colorScheme.error)
                    : null,
              ),
            ),
          for (var i = 0; i < items.length; i++) ...[
            _itemCard(i),
            const SizedBox(height: 8),
          ],
          if (items.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 12),
              child: Text('Chưa có hạng mục báo giá.'),
            ),
          OutlinedButton.icon(
            onPressed: busy || items.length >= 100 ? null : _editItem,
            icon: const Icon(Icons.add_circle_outline),
            label: const Text('Thêm hạng mục báo giá'),
          ),
          const SizedBox(height: 12),
          QuotationAmountSummary(
            total: total,
            deposit: widget.order.appliedDeposit,
          ),
          const SizedBox(height: 12),
          if (widget.onCancel != null)
            OutlinedButton(
              onPressed: busy ? null : widget.onCancel,
              child: const Text('Hủy chỉnh sửa'),
            ),
          FilledButton(
            onPressed: busy ? null : save,
            child: Text(busy ? 'Đang xử lý...' : 'Lưu lịch sử sửa chữa'),
          ),
        ],
      ),
    );
    if (widget.embedded) return content;
    return Scaffold(
      appBar: AppBar(title: const Text('Báo giá sửa chữa')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: content,
      ),
    );
  }
}

const _quotationItemTypes = {
  'material': 'Vật tư',
  'labor': 'Nhân công',
  'replacement_part': 'Linh kiện',
  'other': 'Khác',
};

class QuotationItemDetails extends StatelessWidget {
  const QuotationItemDetails({
    required this.title,
    required this.itemType,
    required this.quantity,
    required this.unitPrice,
    super.key,
  });

  final String title, itemType;
  final int quantity;
  final double unitPrice;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(title, style: theme.textTheme.titleSmall),
            DecoratedBox(
              decoration: BoxDecoration(
                border: Border.all(
                  color: scheme.primary.withValues(alpha: .24),
                ),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                child: Text(
                  _quotationItemTypes[itemType] ?? 'Khác',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: scheme.primary,
                  ),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text.rich(
          TextSpan(
            children: [
              TextSpan(text: 'Số lượng $quantity × ${_money(unitPrice)} = '),
              TextSpan(
                text: _money(quantity * unitPrice),
                style: TextStyle(
                  color: scheme.primary,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
          style: theme.textTheme.bodySmall?.copyWith(
            color: scheme.onSurfaceVariant,
          ),
        ),
      ],
    );
  }
}

class QuotationAmountSummary extends StatelessWidget {
  const QuotationAmountSummary({
    required this.total,
    required this.deposit,
    super.key,
  });

  final num total, deposit;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dividerColor = scheme.onSurface.withValues(alpha: .16);

    Widget amountRow(String label, num value, TextStyle? style) => Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(child: Text(label, style: style)),
        const SizedBox(width: 12),
        Expanded(
          child: Text(_money(value), textAlign: TextAlign.end, style: style),
        ),
      ],
    );

    return Column(
      children: [
        Divider(height: 16, color: dividerColor),
        amountRow('Tổng báo giá:', total, theme.textTheme.titleSmall),
        const SizedBox(height: 4),
        amountRow(
          'Cọc đã áp dụng:',
          deposit,
          theme.textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
        ),
        Divider(height: 16, color: dividerColor),
        amountRow(
          'Thu trực tiếp:',
          (total - deposit).clamp(0, double.infinity),
          theme.textTheme.titleSmall?.copyWith(color: scheme.primary),
        ),
      ],
    );
  }
}

String _money(num value) =>
    '${NumberFormat.decimalPattern('vi_VN').format(value)} đ';

String _priceText(double value) =>
    value.toString().replaceFirst(RegExp(r'\.0$'), '');

String? _integer(String? value, int min, int max) {
  final number = int.tryParse(value ?? '');
  return number == null || number < min || number > max
      ? 'Nhập số nguyên từ $min đến $max.'
      : null;
}

String? _amount(String? value) {
  final number = double.tryParse(value ?? '');
  return number == null || !number.isFinite || number < 0 || number > 1000000000
      ? 'Nhập số tiền không âm hợp lệ.'
      : null;
}

class _ItemDraft {
  _ItemDraft({
    String name = '',
    int count = 1,
    double amount = 0,
    this.type = 'material',
    this.original = const {},
  }) : title = TextEditingController(text: name),
       quantity = TextEditingController(text: '$count'),
       price = TextEditingController(text: _priceText(amount));
  factory _ItemDraft.fromItem(QuotationItem item) => _ItemDraft(
    name: item.title,
    count: item.quantity,
    amount: item.unitPrice,
    type: item.itemType,
    original: item.toJson(),
  );
  final TextEditingController title, quantity, price;
  String type;
  Map<String, dynamic> original;
  void dispose() {
    title.dispose();
    quantity.dispose();
    price.dispose();
  }
}

class _QuotationHistoryField extends StatefulWidget {
  const _QuotationHistoryField({
    required this.controller,
    required this.search,
    required this.onSelected,
  });

  final TextEditingController controller;
  final Future<List<QuotationItem>> Function(String) search;
  final ValueChanged<QuotationItem> onSelected;

  @override
  State<_QuotationHistoryField> createState() => _QuotationHistoryFieldState();
}

class _QuotationHistoryFieldState extends State<_QuotationHistoryField> {
  Timer? _timer;
  int _request = 0;
  List<QuotationItem> _items = [];
  String? _message;

  void _onChanged(String value) {
    _timer?.cancel();
    final request = ++_request;
    final query = value.trim();
    setState(() {
      _items = [];
      _message = query.length >= 2 ? 'Đang tìm hạng mục tương tự…' : null;
    });
    if (query.length < 2) return;
    _timer = Timer(const Duration(milliseconds: 450), () async {
      try {
        final items = await widget.search(query);
        if (!mounted || request != _request) return;
        setState(() {
          _items = items.take(3).toList();
          _message = items.isEmpty ? 'Chưa có hạng mục tương tự.' : null;
        });
      } catch (_) {
        if (!mounted || request != _request) return;
        setState(
          () => _message = 'Chưa tải được gợi ý. Bạn có thể nhập thủ công.',
        );
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      TextFormField(
        controller: widget.controller,
        maxLength: 200,
        textCapitalization: TextCapitalization.sentences,
        textInputAction: TextInputAction.next,
        decoration: const InputDecoration(
          labelText: 'Tên hạng mục',
          hintText: 'Ví dụ: Thay tụ điện',
          counterText: '',
        ),
        onChanged: _onChanged,
        validator: (value) =>
            value == null || value.trim().isEmpty ? 'Nhập tên hạng mục.' : null,
      ),
      if (_message != null)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Semantics(
            liveRegion: true,
            child: Text(
              _message!,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        ),
      if (_items.isNotEmpty) ...[
        const SizedBox(height: 8),
        Material(
          color: Theme.of(context).colorScheme.surfaceContainerLowest,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
            side: BorderSide(
              color: Theme.of(
                context,
              ).colorScheme.primary.withValues(alpha: .22),
            ),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 2),
                child: Text(
                  'Gợi ý từ lịch sử sửa chữa',
                  style: Theme.of(context).textTheme.labelLarge?.copyWith(
                    color: Theme.of(context).colorScheme.primary,
                  ),
                ),
              ),
              for (var i = 0; i < _items.length; i++) ...[
                if (i > 0) const Divider(height: 1, indent: 12, endIndent: 12),
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 12),
                  title: Text(_items[i].title),
                  subtitle: Text(
                    'Đơn giá tham khảo: ${_money(_items[i].unitPrice)}',
                  ),
                  trailing: Icon(
                    Icons.add_rounded,
                    color: Theme.of(context).colorScheme.primary,
                  ),
                  onTap: () {
                    widget.onSelected(_items[i]);
                    setState(() => _items = []);
                  },
                ),
              ],
            ],
          ),
        ),
      ],
    ],
  );
}
