const paths = {
  general: "M4 5h7m4 0h5M4 12h3m4 0h9M4 19h9m4 0h3 M11 3v4h4V3zM7 10v4h4v-4zM13 17v4h4v-4z",
  avif: "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 16l5-5 5 5 3-3 5 5 M14 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0",
  night: "M20.8 14.5A9 9 0 0 1 9.5 3.2a9 9 0 1 0 11.3 11.3Z M17 3v6m-3-3h6",
  tags: "M3 4v7l9 10 9-9-9-9H4a1 1 0 0 0-1 1ZM7 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0",
  links: "M9 15l6-6 M8 9l-3 3a5 5 0 0 0 7 7l3-3 M16 15l3-3a5 5 0 0 0-7-7L9 8",
  memo: "M14 2 4 14h7l-1 8L20 10h-7z",
  move: "M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4",
  outline: "M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2",
  search: "M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M15 15l6 6",
  reset: "M3 4v6h6M3 10a9 9 0 1 1 1 7",
};

export function icon(key: keyof typeof paths) {
  return '<svg aria-hidden="true" class="tt-icon" viewBox="0 0 24 24"><path d="' + paths[key] + '"/></svg>';
}

export function mountain() {
  let trees = "";
  for (let i = 0; i < 77; i++) {
    const x = i * 4.6;
    const y = 126 + 13 * Math.sin(x / 67) - Math.abs(x - 166) * 0.045;
    const h = 14 + Math.sin(x * 3) * 7 + Math.cos(x * 0.4) * 6 +
      (Math.max(0, 68 - x) + Math.max(0, x - 280)) * 0.56;
    trees += `<path transform="translate(${x} ${y}) scale(${h / 30})" d="M0 -30l-5 12h2l-5 10h3l-6 11h22L5-8h3L3-18h2z"/>`;
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 352 162" preserveAspectRatio="xMidYMid slice">' +
    '<path fill="#fff7e6" d="M0 0h352v162H0z"/><circle fill="#e88d46" cx="251" cy="46" r="25"/>' +
    '<path fill="#ebd9b9" d="M0 66l31-9 29 7 16-5 31 12 71-17 46 16 38-11 21 4 26-14 43 12v75H0"/>' +
    '<path fill="#90afb5" d="M0 74l38-21 30 11 29-18 10 1 30-23 47 36 13-5 24 17 15-3 60 28-296 38z"/>' +
    '<path fill="#fdf8e8" d="M91 59l46-35 47 36-35-20 5 12-18-14-8 13-6-5-10 10-1-7z"/>' +
    '<path fill="#54808b" d="M0 85l25-11 30 7 82-57-6 14-10 13 8-4-18 25-15 18 19-9 33-31 16 17 16-3 29 10 25 17 118 7v58H0z"/>' +
    '<path fill="#375963" d="M0 63l37 12 21 15 40 4 25-11 13-8 52 23 57-12 36-13 22 7 49-21v103H0z"/>' +
    '<path fill="#dfd0aa" d="M123 103h139l-66 6 45 6-74 9 10 11-45 3 22-17 59-5-47-7z"/>' +
    '<g fill="#1c3c43">' + trees + '<path d="M0 116l33 10 31 2 61 10 44-3 48-10 52-3 83-26v66H0z"/></g>' +
    '<path fill="none" stroke="#455b5f" stroke-width="1.6" stroke-linecap="round" d="M47 37q4-1 7 2 2-4 7-4M65 26q3 0 5 2 2-3 5-3M75 39q3-1 5 2 2-3 5-3"/></svg>';
}
