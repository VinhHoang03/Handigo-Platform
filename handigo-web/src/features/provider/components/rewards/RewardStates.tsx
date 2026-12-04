import { Skeleton, SkeletonRegion } from '@/components/common/Skeleton';

export function RewardLoading() {
  return (
    <SkeletonRegion>
      <div className="space-y-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-28 w-full" rounded="rounded-lg" />
      </div>
    </SkeletonRegion>
  );
}

export function RewardError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-lg bg-error/10 p-4 text-sm text-error">
      <p>{message}</p>
      <button type="button" onClick={onRetry} className="mt-3 rounded-lg bg-error px-4 py-2 font-semibold text-on-error">Thử lại</button>
    </div>
  );
}
