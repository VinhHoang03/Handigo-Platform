import { ReliableImage } from '@/components/common/ReliableImage';
import { normalizeImageUrl } from '@/utils/imageUrl';

export function AdminEvidenceImages({ images, label }: { images?: string[]; label: string }) {
  if (!images?.length) return null;
  return <div className="grid grid-cols-3 gap-2">
    {images.map((url, index) => <a key={`${url}-${index}`} href={normalizeImageUrl(url)} target="_blank" rel="noreferrer" title={`Xem ${label.toLowerCase()} ${index + 1}`} className="aspect-square overflow-hidden rounded-xl border border-outline-variant/30 focus-visible:outline-2 focus-visible:outline-primary">
      <ReliableImage src={url} alt={`${label} ${index + 1}`} className="h-full w-full object-cover" />
    </a>)}
  </div>;
}
