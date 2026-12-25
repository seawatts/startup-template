import { Link } from '@seawatts/ui/custom/link';
import { formatDate } from '@seawatts/ui/lib/format-date';
import { Image, type Picture } from '~/components/image';

export default function Author({
  name,
  image,
  twitterUsername,
  updatedAt,
  imageOnly,
}: {
  name: string;
  image: Picture;
  twitterUsername: string;
  updatedAt?: string;
  imageOnly?: boolean;
}) {
  if (imageOnly) {
    return (
      <Image
        alt={name}
        className="size-9 rounded-full transition-all group-hover:brightness-90"
        sizes="36px"
        src={image}
      />
    );
  }

  if (updatedAt) {
    return (
      <div className="flex items-center space-x-3">
        <Image
          alt={name}
          className="size-9 rounded-full"
          sizes="36px"
          src={image}
        />
        <div className="flex flex-col">
          <p className="text-sm text-gray-500">Written by {name}</p>
          <time
            className="text-sm font-light text-gray-400"
            dateTime={updatedAt}
          >
            Last updated {formatDate(updatedAt)}
          </time>
        </div>
      </div>
    );
  }

  return (
    <Link
      className="group flex items-center space-x-3"
      href={`https://twitter.com/${twitterUsername}`}
      rel="noopener noreferrer"
      target="_blank"
    >
      <Image
        alt={name}
        className="size-10 rounded-full transition-all group-hover:brightness-90"
        sizes="40px"
        src={image}
      />
      <div className="flex flex-col">
        <p className="font-semibold text-gray-700">{name}</p>
        <p className="text-sm text-gray-500">@{twitterUsername}</p>
      </div>
    </Link>
  );
}
