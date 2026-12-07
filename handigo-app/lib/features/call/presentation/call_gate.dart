import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'call_controller.dart';

/// Phủ màn hình cuộc gọi lên toàn ứng dụng để nhận máy từ bất kỳ trang nào.
class CallGate extends ConsumerWidget {
  const CallGate({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final controller = ref.watch(callControllerProvider);
    return Stack(
      children: [
        child,
        if (controller != null)
          Positioned.fill(
            child: ListenableBuilder(
              listenable: controller,
              builder: (context, _) => controller.phase == CallPhase.idle
                  ? const SizedBox.shrink()
                  : CallView(controller: controller),
            ),
          ),
      ],
    );
  }
}

class CallView extends StatelessWidget {
  const CallView({super.key, required this.controller});
  final CallController controller;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final phase = controller.phase;
    final seconds = controller.duration.inSeconds;
    final status = switch (phase) {
      CallPhase.outgoing => 'Đang gọi...',
      CallPhase.incoming => 'Cuộc gọi thoại đến',
      CallPhase.connecting => 'Đang kết nối...',
      CallPhase.connected =>
        '${(seconds ~/ 60).toString().padLeft(2, '0')}:${(seconds % 60).toString().padLeft(2, '0')}',
      _ => controller.message,
    };
    final active =
        phase == CallPhase.connecting || phase == CallPhase.connected;
    return Material(
      color: theme.colorScheme.surface,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            children: [
              const Spacer(),
              CircleAvatar(
                radius: 48,
                backgroundColor: theme.colorScheme.primaryContainer,
                child: Icon(
                  Icons.person,
                  size: 48,
                  color: theme.colorScheme.onPrimaryContainer,
                ),
              ),
              const SizedBox(height: 20),
              Text(
                controller.peerName,
                textAlign: TextAlign.center,
                style: theme.textTheme.headlineSmall,
              ),
              if (controller.orderCode.isNotEmpty)
                Text('Đơn #${controller.orderCode}'),
              const SizedBox(height: 12),
              Text(status, textAlign: TextAlign.center),
              const Spacer(),
              if (phase == CallPhase.ended)
                OutlinedButton(
                  onPressed: controller.dismiss,
                  child: const Text('Đóng'),
                )
              else
                Wrap(
                  spacing: 28,
                  runSpacing: 16,
                  alignment: WrapAlignment.center,
                  children: [
                    if (phase == CallPhase.incoming)
                      _CallButton(
                        icon: Icons.call,
                        label: 'Nghe máy',
                        color: theme.colorScheme.primary,
                        onPressed: controller.accept,
                      ),
                    if (active)
                      _CallButton(
                        icon: controller.muted ? Icons.mic_off : Icons.mic,
                        label: controller.muted ? 'Bật micro' : 'Tắt micro',
                        color: theme.colorScheme.secondary,
                        onPressed: controller.toggleMute,
                      ),
                    if (active && !kIsWeb)
                      _CallButton(
                        icon: controller.speaker
                            ? Icons.volume_up
                            : Icons.hearing,
                        label: controller.speaker ? 'Loa ngoài' : 'Loa trong',
                        color: theme.colorScheme.secondary,
                        onPressed: controller.toggleSpeaker,
                      ),
                    _CallButton(
                      icon: Icons.call_end,
                      label: phase == CallPhase.incoming
                          ? 'Từ chối'
                          : 'Kết thúc',
                      color: theme.colorScheme.error,
                      onPressed: controller.hangUp,
                    ),
                  ],
                ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }
}

class _CallButton extends StatelessWidget {
  const _CallButton({
    required this.icon,
    required this.label,
    required this.color,
    required this.onPressed,
  });
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onPressed;

  // Lớp phủ nằm ngoài Navigator nên không dùng tooltip.
  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      IconButton.filled(
        onPressed: onPressed,
        iconSize: 30,
        padding: const EdgeInsets.all(18),
        style: IconButton.styleFrom(
          backgroundColor: color,
          foregroundColor: Colors.white,
        ),
        icon: Icon(icon, semanticLabel: label),
      ),
      const SizedBox(height: 6),
      Text(label),
    ],
  );
}
