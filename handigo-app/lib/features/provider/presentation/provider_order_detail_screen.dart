import '../../../app/providers/app_providers.dart';
import 'package:go_router/go_router.dart';
import 'slide_to_start_order.dart';
import 'provider_cancel_order_dialog.dart';
import 'provider_no_show_screen.dart';
import 'provider_account_screens.dart';
import '../../orders/presentation/order_payment_panel.dart';
import '../../orders/presentation/order_detail_overview.dart';
import '../../orders/presentation/order_followup_panel.dart';
import '../../../shared/widgets/app_feedback.dart';
import 'provider_order_directions_sheet.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'quotation_editor_screen.dart';
import 'completion_screen.dart';
import 'provider_order_feedback_panel.dart';
import 'package:intl/intl.dart';
import '../../orders/domain/order_summary.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/widgets/app_states.dart';
import '../../orders/presentation/order_screens.dart';
import '../../orders/presentation/order_reschedule_panel.dart';
import '../../orders/presentation/tracking_screen.dart';
import 'provider_screens.dart';
import 'provider_schedule_preview.dart';

class ProviderOrderDetailScreen extends ConsumerStatefulWidget {
  const ProviderOrderDetailScreen({required this.orderId, super.key});
  final String orderId;
  @override
  ConsumerState<ProviderOrderDetailScreen> createState() =>
      _ProviderOrderDetailScreenState();
}

class _ProviderOrderDetailScreenState
    extends ConsumerState<ProviderOrderDetailScreen> {
  String get orderId => widget.orderId;
  bool busy = false;
  RepairQuotation? quotation;
  bool quotationLoaded = false;
  bool editingQuotation = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(_loadQuotation);
  }

  Future<void> _loadQuotation() async {
    try {
      final value = await ref.refresh(orderQuotationProvider(orderId).future);
      if (mounted) {
        setState(() {
          quotation = value;
          quotationLoaded = true;
        });
      }
    } catch (_) {
      if (mounted) setState(() => quotationLoaded = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(orderQuotationProvider(orderId), (_, next) {
      next.whenData((value) {
        if (mounted) {
          setState(() {
            quotation = value;
            quotationLoaded = true;
          });
        }
      });
    });
    ref.watch(orderQuotationProvider(orderId));
    final state = ref.watch(orderDetailProvider(orderId));
    final order = state.hasValue ? state.value : null;
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        bottom: _reloading
            ? const PreferredSize(
                preferredSize: Size.fromHeight(2),
                child: LinearProgressIndicator(minHeight: 2),
              )
            : null,
        title: Text(
          order?.code.isNotEmpty == true
              ? 'Đơn ${order!.code}'
              : 'Chi tiết đơn',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: Theme.of(
            context,
          ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600),
        ),
        actions: [
          PopupMenuButton<String>(
            tooltip: 'Tác vụ đơn hàng',
            icon: const Icon(Icons.more_vert),
            enabled: !busy,
            color: scheme.surfaceContainerLowest,
            surfaceTintColor: Colors.transparent,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
            ),
            itemBuilder: (_) => [
              _orderMenuItem(
                value: 'reload',
                icon: Icons.refresh_rounded,
                label: 'Tải lại đơn',
              ),
              if (order != null)
                _orderMenuItem(
                  value: 'report',
                  icon: Icons.flag_outlined,
                  label: 'Báo cáo đơn',
                ),
              if (order != null &&
                  (_canReportNoShow(order) || _canCancel(order)))
                const PopupMenuDivider(),
              if (order != null && _canReportNoShow(order))
                _orderMenuItem(
                  value: 'no-show',
                  icon: Icons.phone_missed_outlined,
                  label: 'Không liên hệ được khách',
                ),
              if (order != null && _canCancel(order))
                _orderMenuItem(
                  value: 'cancel',
                  icon: Icons.cancel_outlined,
                  label: 'Hủy đơn dịch vụ',
                ),
            ],
            onSelected: (action) {
              final current = ref
                  .read(orderDetailProvider(orderId))
                  .asData
                  ?.value;
              if (action == 'reload') {
                _reloadOrder();
              } else if (current != null && action == 'report') {
                showOrderReport(context, current);
              } else if (current != null && action == 'no-show') {
                _reportNoShow(current);
              } else if (current != null && action == 'cancel') {
                _cancelOrder(current);
              }
            },
          ),
        ],
      ),
      body: state.when(
        skipError: true,
        loading: () => const AppLoading(),
        error: (error, _) => AppMessage(
          message: _message(error),
          onRetry: () {
            ref.invalidate(orderDetailProvider(orderId));
            _loadQuotation();
          },
        ),
        data: (order) => ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
          children: [
            if (order.canTrack)
              OrderTrackingScreen(
                key: ValueKey('tracking-${order.id}'),
                orderId: order.id,
                embedded: true,
                embeddedHeaderBuilder: (context, hasMap) =>
                    _addressCard(context, order, showDirections: !hasMap),
              )
            else
              _addressCard(context, order, showDirections: true),
            const SizedBox(height: 12),
            OrderDetailOverview(order: order, providerView: true),
            if (order.orderType == 'scheduled' &&
                !order.hasArrived &&
                order.rescheduleEligibility != null) ...[
              const SizedBox(height: 12),
              OrderReschedulePanel(
                order: order,
                providerView: true,
                onChanged: () {
                  ref.invalidate(providerOrdersProvider);
                  ref.invalidate(providerOrderPageProvider);
                  ref.invalidate(providerOverviewProvider);
                },
              ),
            ],
            if (order.customerNoShowStatus != null) ...[
              const SizedBox(height: 12),
              _DetailSection(
                title: 'Liên hệ khách hàng',
                icon: Icons.person_off_outlined,
                child: Text(switch (order.customerNoShowStatus) {
                  'pending' =>
                    'Báo cáo khách không có mặt đang chờ duyệt. Chưa thể lập báo giá hoặc bắt đầu làm việc.',
                  'approved' =>
                    'Báo cáo đã được chấp thuận. Kết quả xử lý đơn và ví đã được cập nhật.',
                  'rejected' =>
                    'Báo cáo không được chấp thuận. Bạn có thể tiếp tục làm việc hoặc liên hệ hỗ trợ.',
                  _ =>
                    'Báo cáo khách không có mặt đã được ghi nhận. Vui lòng tải lại để xem kết quả.',
                }),
              ),
            ],
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    OrderPaymentHeader(order: order),
                    const SizedBox(height: 12),
                    OrderPaymentSummary(
                      order: order,
                      quotation: quotation,
                      providerView: true,
                    ),
                    if (!order.inspectionRequired &&
                        !order.noShowBlocksWork &&
                        order.status == 'completed' &&
                        order.paymentMethod == 'cash') ...[
                      const SizedBox(height: 16),
                      if (order.paymentStatus == 'paid')
                        const Row(
                          children: [
                            Icon(
                              Icons.check_circle_outline,
                              color: Color(0xFF15803D),
                              size: 20,
                            ),
                            SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Đã xác nhận nhận tiền mặt',
                                style: TextStyle(
                                  color: Color(0xFF15803D),
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ],
                        )
                      else if (order.paymentStatus == 'unpaid' &&
                          order.totalAmount != null)
                        FilledButton.icon(
                          onPressed: busy
                              ? null
                              : () => _confirmCashPayment(order),
                          icon: const Icon(Icons.payments_outlined),
                          label: Text(
                            busy
                                ? 'Đang xác nhận...'
                                : 'Xác nhận đã nhận tiền mặt',
                          ),
                        ),
                    ],
                  ],
                ),
              ),
            ),
            if (order.status == 'completed')
              ProviderOrderFeedbackPanel(orderId: orderId),
            if (order.completionEvidenceImages.isNotEmpty)
              _images(
                'Ảnh nghiệm thu',
                order.completionEvidenceImages,
                note: order.completionNote,
              ),
            if (order.completionEvidenceImages.isEmpty &&
                order.completionNote != null)
              Text(order.completionNote!),
            if (order.inspectionRequired && !order.noShowBlocksWork)
              _quotationSummary(order),
            const SizedBox(height: 12),
            OrderProgressTimeline(order: order),
            if (state.hasError)
              AppMessage(
                message:
                    'Chưa đồng bộ được đơn hàng. Đang hiển thị dữ liệu gần nhất.',
                onRetry: () => ref.invalidate(orderDetailProvider(orderId)),
              ),
          ],
        ),
      ),
      bottomNavigationBar:
          order == null ||
              !['accepted', 'in_progress'].contains(order.status) ||
              (_canSaveAndStart(order) && _showsQuotationEditor(order))
          ? null
          : Container(
              decoration: BoxDecoration(
                color: scheme.surfaceContainerLowest,
                border: Border(
                  top: BorderSide(
                    color: scheme.outlineVariant.withValues(alpha: .3),
                  ),
                ),
              ),
              child: SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (order.status == 'accepted' && !order.hasArrived)
                        SlideToStartOrder(
                          key: const ValueKey('arrival-slide'),
                          busy: busy,
                          enabled: order.appointmentConfirmed,
                          onConfirmed: () => _arrive(order),
                          label: 'Đã đến nơi',
                          semanticLabel:
                              'Vuốt sang phải để xác nhận đã đến nơi',
                        )
                      else if (order.status == 'accepted')
                        FilledButton.icon(
                          onPressed:
                              busy ||
                                  !order.canStart(quotation) ||
                                  (order.inspectionRequired && !quotationLoaded)
                              ? null
                              : () => _run(
                                  context,
                                  ref,
                                  () => ref
                                      .read(providerRepositoryProvider)
                                      .startOrder(orderId),
                                  'Đã bắt đầu thực hiện đơn.',
                                ),
                          icon: const Icon(Icons.play_arrow_rounded),
                          label: Text(
                            busy ? 'Đang xử lý...' : 'Bắt đầu thực hiện',
                          ),
                        )
                      else
                        SlideToStartOrder(
                          key: const ValueKey('completion-slide'),
                          busy: busy,
                          enabled:
                              !order.inspectionRequired ||
                              (quotationLoaded && quotation?.usable == true),
                          onConfirmed: () => _complete(context, ref),
                          label: 'Hoàn tất & nghiệm thu',
                          semanticLabel:
                              'Vuốt sang phải để mở nghiệm thu hoàn tất đơn',
                        ),
                    ],
                  ),
                ),
              ),
            ),
    );
  }

  Widget _addressCard(
    BuildContext context,
    OrderDetail order, {
    required bool showDirections,
  }) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Card(
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: showDirections
            ? () => AppBottomSheet.show<void>(
                context,
                builder: (_) => ProviderOrderDirectionsSheet(order: order),
              )
            : null,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: scheme.secondaryContainer,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  Icons.location_on_outlined,
                  color: scheme.onSecondaryContainer,
                  size: 20,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Địa chỉ', style: theme.textTheme.bodySmall),
                    const SizedBox(height: 4),
                    Text(
                      order.addressLabel?.isNotEmpty == true
                          ? order.addressLabel!
                          : 'Chưa có thông tin địa chỉ',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              if (showDirections) ...[
                const SizedBox(width: 8),
                const Icon(Icons.chevron_right),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _run(
    BuildContext context,
    WidgetRef ref,
    Future<void> Function() action,
    String success,
  ) async {
    if (busy || !mounted) return;
    if (orderId.startsWith('preview-')) {
      AppToast.show(
        context,
        'Chế độ xem thử: thao tác này không ghi vào hệ thống.',
        type: AppToastType.warning,
      );
      return;
    }
    setState(() => busy = true);
    try {
      await action();
      if (!mounted) return;
      ref.invalidate(orderDetailProvider(orderId));
      ref.invalidate(providerOrdersProvider);
      ref.invalidate(providerOrderPageProvider);
      ref.invalidate(providerOverviewProvider);
      await ref.read(orderDetailProvider(orderId).future);
      await _loadQuotation();
      if (context.mounted) {
        AppToast.show(context, success, type: AppToastType.success);
      }
    } catch (error) {
      if (context.mounted) {
        AppToast.show(context, _message(error), type: AppToastType.error);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<bool?> _showReceivedPaymentDialog(
    double amount, {
    RepairQuotation? current,
    double appliedDeposit = 0,
  }) => showDialog<bool>(
    context: context,
    builder: (context) {
      final scheme = Theme.of(context).colorScheme;
      final buttonShape = RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
      );
      return AlertDialog(
        backgroundColor: scheme.surfaceContainerLowest,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        insetPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
        constraints: const BoxConstraints(maxWidth: 420),
        titlePadding: const EdgeInsets.fromLTRB(24, 24, 24, 0),
        contentPadding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
        actionsPadding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
        title: Column(
          children: [
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(
                color: scheme.primary.withValues(alpha: .08),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Icon(
                Icons.payments_outlined,
                color: scheme.primary,
                size: 30,
              ),
            ),
            const SizedBox(height: 18),
            Text(
              current == null
                  ? 'Xác nhận nhận tiền mặt'
                  : 'Xác nhận đã nhận tiền',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 21,
                fontWeight: FontWeight.w700,
                color: scheme.onSurface,
              ),
            ),
          ],
        ),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'Vui lòng kiểm tra số tiền đã nhận từ khách trước khi xác nhận.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: scheme.onSurfaceVariant,
                  fontSize: 14,
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 20),
              if (current != null) ...[
                Row(
                  children: [
                    const Expanded(child: Text('Tổng báo giá')),
                    Text(_money(current.finalAmount)),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    const Expanded(child: Text('Cọc đã áp dụng')),
                    Text(_money(appliedDeposit)),
                  ],
                ),
                const SizedBox(height: 16),
              ],
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: scheme.primary.withValues(alpha: .05),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: scheme.primary.withValues(alpha: .12),
                  ),
                ),
                child: Column(
                  children: [
                    Text(
                      current == null
                          ? 'Số tiền cần nhận'
                          : 'Thu trực tiếp từ khách',
                      style: TextStyle(
                        color: scheme.onSurfaceVariant,
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      _money(amount),
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: scheme.primary,
                        fontSize: 30,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    Icons.info_outline_rounded,
                    size: 18,
                    color: scheme.onSurfaceVariant,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      current == null
                          ? 'Chỉ xác nhận khi bạn đã nhận đủ tiền mặt từ khách.'
                          : 'Chỉ xác nhận khi bạn đã nhận đủ số tiền còn lại từ khách.',
                      style: TextStyle(
                        color: scheme.onSurfaceVariant,
                        fontSize: 13,
                        height: 1.45,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        actions: [
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 50),
                    shape: buttonShape,
                    side: BorderSide(
                      color: scheme.outlineVariant.withValues(alpha: .6),
                    ),
                  ),
                  onPressed: () => Navigator.pop(context, false),
                  child: const Text('Quay lại'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(0, 50),
                    shape: buttonShape,
                    textStyle: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  onPressed: () => Navigator.pop(context, true),
                  child: const Text('Đã nhận đủ'),
                ),
              ),
            ],
          ),
        ],
      );
    },
  );

  Future<void> _confirmCashPayment(OrderDetail order) async {
    final amount = order.totalAmount;
    if (busy || amount == null) return;
    final owner = ref.read(authControllerProvider).user?.id;
    final accepted = await _showReceivedPaymentDialog(amount);
    if (accepted != true ||
        !mounted ||
        owner == null ||
        ref.read(authControllerProvider).user?.id != owner) {
      return;
    }
    final current = ref.read(orderDetailProvider(orderId)).asData?.value;
    if (current == null ||
        current.inspectionRequired ||
        current.noShowBlocksWork ||
        current.status != 'completed' ||
        current.paymentMethod != 'cash' ||
        current.paymentStatus != 'unpaid' ||
        current.totalAmount != amount) {
      AppToast.show(
        context,
        'Trạng thái hoặc số tiền đã thay đổi. Vui lòng kiểm tra lại đơn.',
        type: AppToastType.warning,
      );
      return;
    }
    await _run(context, ref, () async {
      await ref
          .read(providerRepositoryProvider)
          .confirmCashPayment(orderId, amount);
      ref.invalidate(providerWalletProvider);
      ref.invalidate(providerWalletTransactionsProvider);
    }, 'Đã xác nhận nhận đủ tiền mặt từ khách.');
  }

  bool _canCancel(OrderDetail order) =>
      order.status == 'accepted' &&
      !order.noShowBlocksWork &&
      order.currentQuotationId == null &&
      quotationLoaded &&
      quotation == null;

  bool _canReportNoShow(OrderDetail order) =>
      order.status == 'accepted' &&
      order.currentQuotationId == null &&
      quotation == null &&
      order.hasArrived &&
      order.customerNoShowStatus == null;

  Future<void> _reportNoShow(OrderDetail order) async {
    if (busy || !_canReportNoShow(order)) return;
    final owner = ref.read(authControllerProvider).user?.id;
    setState(() => busy = true);
    try {
      await ref
          .read(providerRepositoryProvider)
          .checkNoShowEligibility(order.id);
      if (!mounted ||
          owner == null ||
          ref.read(authControllerProvider).user?.id != owner) {
        return;
      }
      final sent = await Navigator.of(context).push<bool>(
        MaterialPageRoute(
          builder: (_) => ProviderNoShowScreen(orderId: order.id),
        ),
      );
      if (!mounted || ref.read(authControllerProvider).user?.id != owner) {
        return;
      }
      ref.invalidate(orderDetailProvider(orderId));
      ref.invalidate(providerOrdersProvider);
      ref.invalidate(providerOrderPageProvider);
      ref.invalidate(providerScheduleOrdersProvider);
      ref.invalidate(providerAssignmentsProvider);
      ref.invalidate(providerOverviewProvider);
      ref.invalidate(providerWalletProvider);
      ref.invalidate(providerWalletTransactionsProvider);
      await ref.read(orderDetailProvider(orderId).future);
      await _loadQuotation();
      if (sent == true && mounted) {
        AppToast.show(
          context,
          'Đã gửi báo cáo khách không có mặt.',
          type: AppToastType.success,
        );
      }
    } catch (error) {
      if (mounted) {
        ref.invalidate(orderDetailProvider(orderId));
        AppToast.show(context, _message(error), type: AppToastType.error);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _arrive(OrderDetail order) => _run(context, ref, () async {
    final owner = ref.read(authControllerProvider).user?.id;
    await ref
        .read(providerLocationServiceProvider)
        .synchronize(
          forArrival: true,
          shouldUpload: () =>
              mounted &&
              owner != null &&
              ref.read(authControllerProvider).user?.id == owner,
        );
    if (!mounted ||
        owner == null ||
        ref.read(authControllerProvider).user?.id != owner) {
      return;
    }
    await ref.read(providerRepositoryProvider).arriveOrder(order.id);
  }, 'Đã xác nhận đến nơi và thông báo cho khách.');

  Future<void> _complete(BuildContext context, WidgetRef ref) async {
    final result = await Navigator.push<bool>(
      context,
      MaterialPageRoute(
        builder: (_) =>
            CompletionScreen(orderId: orderId, quotation: quotation),
      ),
    );
    if (!mounted) return;
    if (result == true) {
      ref.invalidate(orderDetailProvider(orderId));
      ref.invalidate(providerOrdersProvider);
      ref.invalidate(providerOrderPageProvider);
      ref.invalidate(providerOverviewProvider);
      await _loadQuotation();
      if (context.mounted) {
        AppToast.show(
          context,
          'Đã xác nhận hoàn thành đơn hàng.',
          type: AppToastType.success,
        );
      }
    }
  }

  Widget _images(String title, List<String> urls, {String? note}) =>
      _DetailSection(
        title: title,
        icon: Icons.image_outlined,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (note != null && note.trim().isNotEmpty) ...[
              Text(note.trim(), style: Theme.of(context).textTheme.bodyMedium),
              const SizedBox(height: 12),
            ],
            if (urls.isNotEmpty)
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final (index, url) in urls.indexed)
                    InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () => _openImageViewer(urls, index),
                      child: SizedBox(
                        width: 100,
                        height: 100,
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: Image.network(
                            url,
                            fit: BoxFit.cover,
                            cacheWidth: 300,
                            errorBuilder: (_, error, stack) =>
                                const Icon(Icons.broken_image_outlined),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
          ],
        ),
      );

  bool _reloading = false;

  Future<void> _reloadOrder() async {
    if (_reloading) return;
    setState(() => _reloading = true);
    try {
      ref.invalidate(orderDetailProvider(orderId));
      await ref.read(orderDetailProvider(orderId).future);
      await _loadQuotation();
    } catch (_) {
      // Lỗi đã được hiển thị bởi trạng thái error của orderDetailProvider.
    } finally {
      if (mounted) setState(() => _reloading = false);
    }
  }

  PopupMenuItem<String> _orderMenuItem({
    required String value,
    required IconData icon,
    required String label,
    bool enabled = true,
  }) => PopupMenuItem<String>(
    value: value,
    enabled: enabled,
    child: Row(
      children: [
        Icon(
          icon,
          size: 20,
          color: value == 'cancel'
              ? Theme.of(context).colorScheme.error
              : Theme.of(context).colorScheme.primary,
        ),
        const SizedBox(width: 12),
        Flexible(
          child: Text(
            label,
            style: value == 'cancel'
                ? TextStyle(color: Theme.of(context).colorScheme.error)
                : null,
          ),
        ),
      ],
    ),
  );

  void _openImageViewer(List<String> urls, int initialIndex) {
    showDialog<void>(
      context: context,
      builder: (_) =>
          _ImageViewerDialog(urls: urls, initialIndex: initialIndex),
    );
  }

  bool _showsQuotationEditor(OrderDetail order) =>
      quotationLoaded &&
      order.canEditQuotation &&
      (order.status != 'accepted' || order.hasArrived) &&
      (quotation == null || (editingQuotation && quotation!.usable));

  bool _canSaveAndStart(OrderDetail order) =>
      order.status == 'accepted' && !orderId.startsWith('preview-');

  Future<void> _onQuotationSaved({required bool startAfterSave}) async {
    if (!mounted) return;
    String? startError;
    try {
      if (startAfterSave) {
        try {
          await ref.read(providerRepositoryProvider).startOrder(orderId);
        } catch (error) {
          startError = _message(error);
        }
      }
      if (!mounted) return;
      ref.invalidate(orderDetailProvider(orderId));
      if (startAfterSave) {
        ref.invalidate(providerOrdersProvider);
        ref.invalidate(providerOrderPageProvider);
        ref.invalidate(providerOverviewProvider);
      }
      await _loadQuotation();
      if (mounted && startAfterSave) {
        AppToast.show(
          context,
          startError == null
              ? 'Đã lưu lịch sử sửa chữa và bắt đầu thực hiện công việc.'
              : 'Đã lưu lịch sử sửa chữa. Chưa thể bắt đầu thực hiện công việc. $startError',
          type: startError == null ? AppToastType.success : AppToastType.error,
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
          editingQuotation = false;
        });
      }
    }
  }

  Widget _quotationSummary(OrderDetail order) => _DetailSection(
    title: 'Báo giá sửa chữa',
    icon: Icons.request_quote_outlined,
    child: _showsQuotationEditor(order)
        ? QuotationEditorScreen(
            key: ValueKey((order.id, quotation?.id)),
            order: order,
            quotation: quotation,
            embedded: true,
            onCancel: quotation == null
                ? null
                : () => setState(() => editingQuotation = false),
            onBusyChanged: (value) {
              if (mounted) setState(() => busy = value);
            },
            onSaved: () =>
                _onQuotationSaved(startAfterSave: _canSaveAndStart(order)),
          )
        : Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (!quotationLoaded)
                OutlinedButton(
                  onPressed: _loadQuotation,
                  child: const Text('Tải lại báo giá'),
                ),
              if (quotationLoaded && quotation == null)
                Text(
                  order.status == 'accepted' && !order.hasArrived
                      ? 'Xác nhận đã đến nơi để lập báo giá.'
                      : 'Cần lưu báo giá trước khi bắt đầu thực hiện.',
                ),
              if (!order.appointmentConfirmed)
                const Text('Đang chờ thanh toán và xác nhận lịch hẹn.'),
              if (order.depositPaidAt == null)
                const Text('Chưa ghi nhận thanh toán tiền cọc.'),
              if (quotation != null) ...[
                for (final item in quotation!.items)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: QuotationItemDetails(
                      title: item.title,
                      itemType: item.itemType,
                      quantity: item.quantity,
                      unitPrice: item.unitPrice,
                    ),
                  ),
                QuotationAmountSummary(
                  total: quotation!.finalAmount,
                  deposit: order.appliedDeposit,
                ),
                if (quotationLoaded &&
                    quotation!.usable &&
                    order.canEditQuotation &&
                    (order.status != 'accepted' || order.hasArrived)) ...[
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: busy
                        ? null
                        : () => setState(() => editingQuotation = true),
                    icon: const Icon(Icons.edit_outlined),
                    label: const Text('Chỉnh sửa'),
                  ),
                ],
                if (order.status == 'completed' && quotation!.usable) ...[
                  if (quotation!.directPaymentConfirmedAt != null &&
                      order.paymentStatus == 'paid')
                    const Text('Đã xác nhận nhận tiền trực tiếp')
                  else
                    FilledButton(
                      onPressed: busy ? null : () => _confirmPayment(order),
                      child: const Text('Xác nhận đã nhận tiền trực tiếp'),
                    ),
                ],
              ],
            ],
          ),
  );

  Future<void> _confirmPayment(OrderDetail order) async {
    final current = quotation;
    if (current == null) return;
    final accepted = await _showReceivedPaymentDialog(
      (current.finalAmount - order.appliedDeposit).clamp(0, double.infinity),
      current: current,
      appliedDeposit: order.appliedDeposit,
    );
    if (accepted == true && mounted) {
      await _run(
        context,
        ref,
        () => ref
            .read(providerRepositoryProvider)
            .confirmQuotationPayment(orderId, current),
        'Đã xác nhận thanh toán báo giá.',
      );
    }
  }

  Future<void> _cancelOrder(OrderDetail order) async {
    if (busy || !_canCancel(order)) return;
    final reason = await showDialog<String>(
      context: context,
      builder: (context) => ProviderCancelOrderDialog(order: order),
    );
    if (reason == null || !mounted) return;
    if (order.id.startsWith('preview-')) {
      ref.read(providerUiPreviewProvider.notifier).cancelPreviewOrder(order.id);
      AppToast.show(
        context,
        'Đã hủy đơn xem thử (không ghi vào hệ thống).',
        type: AppToastType.success,
      );
      return;
    }
    final current = ref.read(orderDetailProvider(orderId)).asData?.value;
    if (current == null ||
        !_canCancel(current) ||
        current.hasArrived != order.hasArrived) {
      AppToast.show(
        context,
        'Đơn đã thay đổi. Vui lòng kiểm tra và chọn lại lý do hủy.',
        type: AppToastType.warning,
      );
      return;
    }
    await _run(
      context,
      ref,
      () => ref.read(orderRepositoryProvider).cancel(order.id, reason),
      'Đã hủy nhận đơn dịch vụ.',
    );
    if (!mounted) return;
    final after = ref.read(orderDetailProvider(orderId)).asData?.value;
    if (after?.status == 'cancelled') {
      GoRouter.maybeOf(context)?.go('/provider/orders');
    }
  }
}

class _ImageViewerDialog extends StatefulWidget {
  const _ImageViewerDialog({required this.urls, required this.initialIndex});
  final List<String> urls;
  final int initialIndex;

  @override
  State<_ImageViewerDialog> createState() => _ImageViewerDialogState();
}

class _ImageViewerDialogState extends State<_ImageViewerDialog> {
  late final PageController _controller = PageController(
    initialPage: widget.initialIndex,
  );
  late int _current = widget.initialIndex;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Dialog.fullscreen(
    backgroundColor: Colors.black,
    child: Stack(
      children: [
        PageView.builder(
          controller: _controller,
          itemCount: widget.urls.length,
          onPageChanged: (index) => setState(() => _current = index),
          itemBuilder: (_, index) => InteractiveViewer(
            minScale: 1,
            maxScale: 4,
            child: Center(
              child: Image.network(
                widget.urls[index],
                fit: BoxFit.contain,
                errorBuilder: (_, error, stack) => const Icon(
                  Icons.broken_image_outlined,
                  color: Colors.white70,
                  size: 48,
                ),
              ),
            ),
          ),
        ),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 4, 0),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    '${_current + 1}/${widget.urls.length}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Đóng',
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close_rounded, color: Colors.white),
                ),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}

class _DetailSection extends StatelessWidget {
  const _DetailSection({
    required this.title,
    required this.icon,
    required this.child,
  });
  final String title;
  final IconData icon;
  final Widget child;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  icon,
                  size: 20,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    title,
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            child,
          ],
        ),
      ),
    ),
  );
}

String _money(double value) => NumberFormat.currency(
  locale: 'vi_VN',
  symbol: 'đ',
  decimalDigits: 0,
).format(value);

String _message(Object error) => error is ApiException
    ? error.message
    : 'Không thể thực hiện thao tác. Vui lòng thử lại.';
