import 'package:flutter/material.dart';

class SlideToStartOrder extends StatefulWidget {
  const SlideToStartOrder({
    required this.onConfirmed,
    this.enabled = true,
    this.busy = false,
    this.label = 'Trượt để bắt đầu xử lý',
    this.semanticLabel,
    super.key,
  });
  final Future<void> Function() onConfirmed;
  final bool enabled, busy;
  final String label;
  final String? semanticLabel;
  @override
  State<SlideToStartOrder> createState() => _SlideToStartOrderState();
}

class _SlideToStartOrderState extends State<SlideToStartOrder> {
  double _progress = 0;
  double _dragStartX = 0;
  bool _submitting = false;
  bool get _enabled => widget.enabled && !widget.busy && !_submitting;

  @override
  void didUpdateWidget(covariant SlideToStartOrder oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_enabled && !_submitting) _progress = 0;
  }

  Future<void> _confirm() async {
    if (!_enabled) return;
    setState(() {
      _submitting = true;
      _progress = 1;
    });
    try {
      await widget.onConfirmed();
    } finally {
      if (mounted) {
        setState(() {
          _submitting = false;
          _progress = 0;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    const handleSize = 48.0;
    const handleInset = 4.0;
    const trackHeight = handleSize + 2 * handleInset;
    const trackRadius = Radius.circular(16);
    final scheme = Theme.of(context).colorScheme;
    final working = widget.busy || _submitting;
    return LayoutBuilder(
      builder: (context, constraints) {
        final travel = (constraints.maxWidth - trackHeight).clamp(
          0.0,
          double.infinity,
        );
        final height =
            trackHeight +
            (MediaQuery.textScalerOf(context).scale(14) - 14).clamp(0, 28);
        final handleLeft = handleInset + travel * _progress;
        final fullyFilled = _progress == 1;
        final trackColor = widget.enabled
            ? scheme.surfaceContainerLow
            : scheme.surfaceContainerHighest;
        return Semantics(
          excludeSemantics: true,
          label: widget.semanticLabel ?? widget.label,
          value: working ? 'Đang xử lý' : '${(_progress * 100).round()}%',
          liveRegion: working,
          increasedValue: '${((_progress + .25).clamp(0, 1) * 100).round()}%',
          decreasedValue: '0%',
          enabled: _enabled,
          onIncrease: !_enabled
              ? null
              : () {
                  setState(() => _progress = (_progress + .25).clamp(0, 1));
                  if (_progress == 1) _confirm();
                },
          onDecrease: !_enabled ? null : () => setState(() => _progress = 0),
          child: Container(
            height: height,
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              color: fullyFilled ? scheme.primary : trackColor,
              borderRadius: const BorderRadius.all(trackRadius),
            ),
            child: Stack(
              children: [
                if ((_enabled || _progress > 0) && !fullyFilled)
                  Positioned(
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: handleLeft + handleSize + handleInset,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: scheme.primary,
                        borderRadius: const BorderRadius.only(
                          topRight: trackRadius,
                          bottomRight: trackRadius,
                        ),
                      ),
                    ),
                  ),
                if (_progress == 0 || fullyFilled)
                  Positioned.fill(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 58),
                      child: Center(
                        child: Text(
                          working ? 'Đang xử lý...' : widget.label,
                          textAlign: TextAlign.center,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: Theme.of(context).textTheme.labelLarge
                              ?.copyWith(
                                color: fullyFilled
                                    ? scheme.onPrimary
                                    : scheme.onSurfaceVariant,
                                fontWeight: FontWeight.w600,
                              ),
                        ),
                      ),
                    ),
                  ),
                Positioned(
                  key: const ValueKey('start-order-slide-position'),
                  left: handleLeft,
                  top: (height - handleSize) / 2,
                  child: GestureDetector(
                    key: const ValueKey('start-order-slide-handle'),
                    behavior: HitTestBehavior.opaque,
                    onHorizontalDragDown: !_enabled
                        ? null
                        : (details) => _dragStartX = details.globalPosition.dx,
                    onHorizontalDragUpdate: !_enabled || travel == 0
                        ? null
                        : (details) => setState(
                            () => _progress =
                                ((details.globalPosition.dx - _dragStartX) /
                                        travel)
                                    .clamp(0, 1),
                          ),
                    onHorizontalDragEnd: !_enabled
                        ? null
                        : (_) {
                            if (_progress >= .98) {
                              _confirm();
                            } else {
                              setState(() => _progress = 0);
                            }
                          },
                    onHorizontalDragCancel: () => setState(() => _progress = 0),
                    child: Container(
                      width: handleSize,
                      height: handleSize,
                      decoration: BoxDecoration(
                        color: scheme.surfaceContainerLowest,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: working
                          ? const Padding(
                              padding: EdgeInsets.all(14),
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : Icon(
                              Icons.keyboard_double_arrow_right_rounded,
                              color: _enabled
                                  ? scheme.primary
                                  : scheme.onSurfaceVariant,
                            ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
