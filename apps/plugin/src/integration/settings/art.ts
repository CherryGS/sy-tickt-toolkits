const paths = {
  bookmarks: "M6 3h12v18l-6-4-6 4z",
  columns: "M3 4h18v16H3zM3 9h18M10 4v16",
  general: "M4 5h7m4 0h5M4 12h3m4 0h9M4 19h9m4 0h3 M11 3v4h4V3zM7 10v4h4v-4zM13 17v4h4v-4z",
  tags: "M3 4v7l9 10 9-9-9-9H4a1 1 0 0 0-1 1ZM7 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0",
  links: "M9 15l6-6 M8 9l-3 3a5 5 0 0 0 7 7l3-3 M16 15l3-3a5 5 0 0 0-7-7L9 8",
  keep: "M3 5h7l2 3h9v12H3zM8 14l3 3 5-6",
  move: "M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4",
  outline: "M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2",
  search: "M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M15 15l6 6",
  reset: "M3 4v6h6M3 10a9 9 0 1 1 1 7",
};

export function icon(key: keyof typeof paths) {
  return '<svg aria-hidden="true" class="tt-icon" viewBox="0 0 24 24"><path d="' + paths[key] + '"/></svg>';
}
