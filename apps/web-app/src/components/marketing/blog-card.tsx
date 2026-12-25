import { Link } from '@seawatts/ui/custom/link';
import { formatDate } from '@seawatts/ui/lib/format-date';
import { Image } from '~/components/image';
import type { Post } from '~/lib/marketing/blog';

export default function BlogCard({
  data,
  priority,
}: {
  data: Post;
  priority?: boolean;
}) {
  return (
    <Link className="block" href={`/blog/${data.slug}`}>
      <div className="bg-background rounded-lg p-4 mb-4 border hover:shadow-sm transition-shadow duration-200">
        {data.image && (
          <Image
            alt={data.title}
            className="h-auto w-full rounded-t-lg object-cover border"
            priority={priority}
            sizes="(min-width: 1024px) 400px, 100vw"
            src={data.image}
          />
        )}
        {!data.image && <div className="bg-gray-200 h-[180px] mb-4 rounded" />}
        <p className="mb-2">
          <time
            className="text-sm text-muted-foreground"
            dateTime={data.publishedAt}
          >
            {formatDate(data.publishedAt)}
          </time>
        </p>
        <h3 className="text-xl font-semibold mb-2">{data.title}</h3>
        <p className="text-foreground mb-4">{data.summary}</p>
      </div>
    </Link>
  );
}
