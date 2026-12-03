import { svg } from "../../svg";

/**
 * Multiwarden: the app icon (indigo vault with a white keyhole), the counterpart of upstream's
 * `BitwardenIcon`. Same shape as the mark in multiwarden-logo.icon.ts.
 */
export const MultiwardenIcon = svg`
<svg width="20" height="20" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
  <title>Multiwarden</title>
  <rect width="100" height="100" rx="22" class="tw-fill-bw-blue"/>
  <circle cx="50" cy="42" r="15" class="tw-fill-text-alt2"/>
  <path d="M42.5 50H57.5L62.5 80H37.5Z" class="tw-fill-text-alt2"/>
</svg>
`;
