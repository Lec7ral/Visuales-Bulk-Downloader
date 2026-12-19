// Fuente única de categorías y ajustes por defecto.
// Content script y popup lo cargan antes de usarlo (globalThis).
globalThis.VBD_DEFAULTS = {
  autoDownloadSubs: false,
  groupSeasons: true,
  maxActive: 3, // descargas simultáneas
  suppressDownloadUi: true, // ocultar avisos del navegador mientras hay cola
  categories: {
    video: { label: "Video", extensions: "mp4,mkv,avi,mov,wmv,flv,webm,ogg,mpg,mpeg,m4v", enabled: true },
    subtitles: { label: "Subtítulos", extensions: "srt,txt", enabled: true },
    archives: { label: "Archivos", extensions: "zip,rar,7z", enabled: false },
    music: { label: "Música", extensions: "mp3,flac,wav,ogg", enabled: false },
    photos: { label: "Fotos", extensions: "jpg,jpeg,png,gif,webp", enabled: false },
    others: { label: "Otros", extensions: "pdf,doc,docx", enabled: false },
  },
};
