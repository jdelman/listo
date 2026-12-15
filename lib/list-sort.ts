import { ITEM_LABELS, itemAvailabilityLabel, type Item, type ItemMetadata, type List } from "./types";

type SortValue = string | number | string[] | undefined;
export type SortField<T> = { key: string; label: string; value: (entry: T) => SortValue };
const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function sortValue(value: SortValue): string | number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) return value.filter((part) => typeof part === "string" && part.trim()).join(", ") || undefined;
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

export function sortByField<T>(entries: T[], field?: SortField<T>, descending = false): T[] {
  if (!field) return entries;
  const direction = descending ? -1 : 1;
  return entries.map((entry) => ({ entry, value: sortValue(field.value(entry)) })).sort((a, b) => {
    if (a.value === undefined) return b.value === undefined ? 0 : 1;
    if (b.value === undefined) return -1;
    if (typeof a.value === "number" && typeof b.value === "number") return direction * (a.value - b.value);
    if (typeof a.value === "number" || typeof b.value === "number") return direction * (typeof a.value === "number" ? -1 : 1);
    return direction * collator.compare(a.value, b.value);
  }).map(({ entry }) => entry);
}

const commonFields: SortField<Item | List>[] = [
  { key: "title", label: "Title", value: (entry) => entry.title },
  { key: "description", label: "Description", value: (entry) => entry.description },
  { key: "tags", label: "Tags", value: (entry) => entry.tags },
  { key: "createdAt", label: "Date created", value: (entry) => Date.parse(entry.createdAt) },
  { key: "updatedAt", label: "Date updated", value: (entry) => Date.parse(entry.updatedAt) },
];

export function listSortFields(itemCounts: ReadonlyMap<string, number>): SortField<List>[] {
  return [
    ...commonFields,
    { key: "itemCount", label: "Item count", value: (list) => itemCounts.get(list.id) ?? 0 },
    { key: "defaultView", label: "View", value: (list) => list.defaultView },
    { key: "sourceUrl", label: "Source URL", value: (list) => list.metadata?.sourceUrl },
    { key: "thumbnailUrl", label: "Thumbnail URL", value: (list) => list.metadata?.thumbnailUrl },
    { key: "spotifyPlaylistId", label: "Spotify playlist ID", value: (list) => list.metadata?.spotifyPlaylistId },
    { key: "spotifySnapshotId", label: "Spotify snapshot ID", value: (list) => list.metadata?.spotifySnapshotId },
  ];
}

const metadataLabels = {
  thumbnailUrl: "Thumbnail URL",
  price: "Price",
  currency: "Currency",
  brand: "Brand",
  material: "Material",
  color: "Color",
  markdown: "Note text",
  platform: "Platform",
  platformId: "Platform ID",
  artists: "Artist credits",
  spotifyUrl: "Spotify URL",
  appleMusicUrl: "Apple Music URL",
  youtubeUrl: "YouTube URL",
  importedListId: "Imported list ID",
  fileName: "File name",
  mimeType: "File type",
  tmdbId: "TMDB ID",
  year: "Year",
  name: "Name",
  size: "Size",
} satisfies Partial<Record<keyof ItemMetadata, string>>;

const metadataFields = (Object.keys(metadataLabels) as (keyof typeof metadataLabels)[]).map((key): SortField<Item> => ({
  key, label: metadataLabels[key], value: (item) => item.metadata[key],
}));

function legacyMusicTitle(item: Item) {
  if (item.type === "album" || item.type === "track") return item.title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
}

function musicTitle(item: Item) {
  if (item.type !== "album" && item.type !== "track") return;
  return item.metadata.title || item.metadata.trackName || item.metadata.name || legacyMusicTitle(item)?.[2] || item.title;
}

function musicArtist(item: Item) {
  return item.metadata.artist || item.metadata.artists?.join(", ") || item.metadata.derived?.attributes.artist || legacyMusicTitle(item)?.[1];
}

const itemFields: SortField<Item>[] = [
  ...commonFields,
  { key: "type", label: "Type", value: (item) => ITEM_LABELS[item.type] },
  { key: "availability", label: "Availability", value: itemAvailabilityLabel },
  { key: "sourceUrl", label: "Source URL", value: (item) => item.sourceUrl || item.metadata.url },
];

const optionalItemFields: SortField<Item>[] = [
  { key: "artist", label: "Artist", value: musicArtist },
  { key: "musicTitle", label: "Album or track title", value: musicTitle },
  ...metadataFields,
  { key: "summary", label: "Processed summary", value: (item) => item.metadata.derived?.summary },
  { key: "processedAt", label: "Date processed", value: (item) => Date.parse(item.metadata.derived?.processedAt ?? "") },
];

export function itemSortFields(items: Item[], selected?: string): SortField<Item>[] {
  const extraFields = new Map<string, SortField<Item>>();
  for (const item of items) {
    for (const name of Object.keys(item.metadata.derived?.attributes ?? {})) {
      const key = `attribute.${name}`;
      if (!extraFields.has(key)) extraFields.set(key, {
        key, label: `${name} (processed)`,
        value: (entry) => {
          const attributes = entry.metadata.derived?.attributes;
          return attributes && Object.hasOwn(attributes, name) ? attributes[name] : undefined;
        },
      });
    }
    for (const measurement of item.metadata.measurements ?? []) {
      const key = `measurement.${measurement.name.trim().toLowerCase()}.${measurement.unit ?? ""}`;
      if (!extraFields.has(key)) extraFields.set(key, {
        key,
        label: `${measurement.name}${measurement.unit ? ` (${measurement.unit})` : " (measurement)"}`,
        value: (entry) => {
          const match = entry.metadata.measurements?.find(({ name, unit }) =>
            name.trim().toLowerCase() === measurement.name.trim().toLowerCase() && unit === measurement.unit);
          if (!match || String(match.value).trim() === "") return;
          const number = Number(match.value);
          return Number.isFinite(number) ? number : match.value;
        },
      });
    }
  }

  const additional = [...optionalItemFields, ...extraFields.values()]
    .filter((field) => field.key === selected || items.some((item) => sortValue(field.value(item)) !== undefined))
    .sort((a, b) => collator.compare(a.label, b.label));

  return [...itemFields, ...additional];
}
