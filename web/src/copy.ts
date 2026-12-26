/*
 * Every word on the site, in the two languages Cairn itself speaks. The customizer's Language
 * switch picks one; nothing else decides it.
 */

export type Lang = "en" | "es";

type Feature = { id: string; tag: string; title: string; body: string; note?: string };
type Group = { group: string; items: [string, string][] };

export type Copy = {
  skip: string;
  nav: { features: string; customize: string; sections: string };
  hero: { a: string; swipe: string; b: string; body: string; try: string; scroll: string; arc: string; arcLink: string };
  install: {
    button: { mobile: string; any: string; soon: (sys: string) => string; get: (sys: string) => string };
    note: { mobile: string; any: string; soon: string; version: (v: string, size: string) => string; free: string };
    otherMac: string;
    other: string;
    title: string;
    mine: string;
    download: (f: string) => string;
    checking: (f: string) => string;
    soonFile: (f: string) => string;
    firstTitle: string;
    firstBody: string;
    stepsFor: string;
    firstOn: (os: string) => string;
    phone: string;
    builds: Record<"mac-arm" | "mac-intel" | "windows" | "linux", { name: string; detail: string; short: string }>;
    steps: Record<"mac" | "windows" | "linux", { title: string; steps: string[] }>;
  };
  exploded: { title: string; body: string; layers: string[] };
  features: Feature[];
  more: { title: string; body: string; groups: Group[] };
  trust: { title: string; body: string; items: string[] };
  footer: { licence: string; github: string; problem: string; privacy: string; terms: string; pause: string; play: string };
  demos: {
    spaces: string[];
    notes: [string, string, string];
    tidy: [string, string, string];
    style: string;
  };
  look: {
    title: string;
    body: string;
    theme: string;
    themes: { system: string; light: string; dark: string };
    accent: string;
    corners: string;
    radii: { square: string; soft: string; round: string };
    font: string;
    fonts: { system: string; rounded: string; mono: string };
    language: string;
    reset: string;
    close: string;
    file: string;
    note: string;
  };
};

export const COPY: Record<Lang, Copy> = {
  en: {
    skip: "Skip to content",
    nav: { features: "Features", customize: "Make it yours", sections: "Sections of this page" },
    hero: {
      a: "A browser you ",
      swipe: "make your own",
      b: ".",
      body: "Pick the colours, shapes, font, layout and language. Start from a preset, then change anything in Settings or in one readable file.",
      try: "Try it on this page",
      scroll: "Scroll to see what it does",
      arc: "Coming from Arc? Cairn reads the files Arc left on your computer and brings over your spaces, pinned tabs and folders.",
      arcLink: "See how",
    },
    install: {
      button: { mobile: "Get it for your computer", any: "See the downloads", soon: (s) => `Coming soon for ${s}`, get: (s) => `Install for ${s}` },
      note: {
        mobile: "Cairn for iPhone and Android is on its way to the App Store and Google Play.",
        any: "Free and open source, for Mac, Windows and Linux.",
        soon: "The first public release is on its way. Watch the repository on GitHub to hear when it's out.",
        version: (v, size) => `Version ${v}, ${size}.`,
        free: "Free and open source.",
      },
      otherMac: "Different Mac or computer?",
      other: "Other computers",
      title: "Install Cairn on your computer.",
      mine: "Your computer",
      download: (f) => `Download ${f}`,
      checking: (f) => `${f}, checking…`,
      soonFile: (f) => `${f}, coming soon`,
      firstTitle: "Opening it the first time",
      firstBody: "These first builds aren't signed yet, so your computer asks once before opening Cairn.",
      stepsFor: "Show the steps for",
      firstOn: (os) => `First open on ${os}`,
      phone: "On a phone? Cairn for iPhone and Android opens the spaces your computer syncs, and is on its way to the App Store and Google Play.",
      builds: {
        "mac-arm": { name: "Mac with Apple silicon", detail: "M1 or later, so most Macs from 2021 on.", short: "Mac (Apple silicon)" },
        "mac-intel": { name: "Mac with Intel", detail: "Older Macs with an Intel processor, on macOS 12 or later.", short: "Mac (Intel)" },
        windows: { name: "Windows", detail: "64-bit Windows 10 and 11.", short: "Windows" },
        linux: { name: "Linux", detail: "64-bit. The .deb for Ubuntu and Debian, the AppImage for the rest.", short: "Linux" },
      },
      steps: {
        mac: {
          title: "Mac",
          steps: [
            "Open the downloaded .dmg and drag Cairn to Applications.",
            "Open Cairn. macOS says it can't verify the developer.",
            "In System Settings, Privacy & Security, scroll down and click Open Anyway. You only do this once.",
          ],
        },
        windows: {
          title: "Windows",
          steps: ["Open the downloaded installer.", "Windows says it protected your PC. Click More info, then Run anyway. You only do this once."],
        },
        linux: {
          title: "Linux",
          steps: ["For the .deb, open it in your software installer, or run sudo apt install ./Cairn-linux-amd64.deb.", "For the AppImage, mark it as executable (chmod +x), then open it."],
        },
      },
    },
    exploded: {
      title: "Take it apart.",
      body: "Every layer of the window is set by a line of your Setup file. Change the line, and the browser follows.",
      layers: ["The sidebar: spaces, pinned tabs, folders and favorites.", "Every page, with ads and trackers already gone.", "Per-site tweaks: zoom, styling, ads on or off.", "The frame around it all: colour, corners and density."],
    },
    features: [
      { id: "spaces", tag: "Spaces", title: "School, work and you, each signed in.", body: "Every space keeps its own Google account, logins, tabs and folders. Give it a timetable and School comes up at 9 on weekdays, Personal after 5." },
      { id: "peek", tag: "Link previews", title: "Links open in a card first.", body: "Click a link in an email, a chat app or a pinned tab and it opens over what you were doing. Keep it as a tab, or close it and nothing is left behind." },
      { id: "notes", tag: "Notes", title: "Notes that float over the page.", body: "Take notes beside a lecture without leaving it. Stamp the moment in the video, add a capture, and slide the notes see-through. Save the notebook as Markdown or PDF." },
      { id: "split", tag: "Split view", title: "Two tabs, side by side.", body: "Read your sources while you write. Click either side and it becomes the active tab, so the address, shortcuts and find follow you." },
      { id: "watch", tag: "Watching", title: "Know the moment a page changes.", body: "Watch a waitlist, a price or a grade portal. Cairn checks it as often as every 5 minutes, signed in as that space, and tells you what changed." },
      { id: "tidy", tag: "Tidy tabs", title: "Tabs that tidy themselves.", body: "Tabs you haven't touched in 12 hours move to the archive on their own. Pinned tabs and folders stay put, and the Library keeps everything that was tidied away." },
      { id: "ads", tag: "Ad blocking", title: "Pages without the clutter.", body: "Ads and trackers are blocked before they load, with Ghostery's engine built in. If a site breaks, turn blocking off for just that site." },
      {
        id: "import",
        tag: "Switching",
        title: "Bring your browser with you.",
        body: "Bookmarks and history from Chrome, Brave, Edge, Vivaldi, Opera, Firefox and Safari. From Arc, your spaces, pinned tabs and folders too. Cairn only reads the other browser's files.",
        note: "Arc stopped opening on December 22, 2026, but its files stay on your Mac or PC. Cairn reads them without Arc running, so Air Traffic Control rules, archived tabs and bookmarks come over too. Its saved passwords go to a file for your password manager, and its extensions can be added again from the Chrome Web Store. Arc is a trademark of The Browser Company. Cairn is independent and isn't affiliated with it.",
      },
    ],
    more: {
      title: "There's a lot more in it.",
      body: "All of it on day one, with no account to make and nothing to pay.",
      groups: [
        {
          group: "Make it yours",
          items: [
            ["Five presets to start from", "Classic, Minimal, Student, Developer and Keyboard-only. Then change any part of it."],
            ["Colour, light and contrast", "Any accent colour, each space its own tint, light or dark or following your computer, and a high-contrast mode."],
            ["Shapes, size and font", "Square, soft or round corners. Compact, comfortable or large. The system font, a rounded one or monospace."],
            ["Layout", "The sidebar on either side or hidden until you reach for it, favorites as a grid or a list, spaces as icons or names."],
            ["English or Español", "Every menu, setting and message, in either language."],
            ["Your rules for each site", "Your own styles, zoom and ad blocking per site, and every shortcut changed to your liking."],
          ],
        },
        {
          group: "Your spaces",
          items: [
            ["Sites that know their space", "Send github.com to Work, and its links open there from anywhere."],
            ["Pick several, move them all", "⌘-click or ⇧-click tabs and folders, then move them to another space or into a new folder, or close them all."],
            ["Swipe between spaces", "Two fingers sideways on the sidebar."],
            ["A private space", "⇧⌘N. Its tabs, cookies and history are never saved."],
            ["Sign out on quit", "Set any account to forget its logins every time Cairn closes."],
            ["Text size per space", "Bigger in School, smaller in Work, set once."],
          ],
        },
        {
          group: "Getting things done",
          items: [
            ["Captures", "Drag over part of a page to copy it as an image. It's kept in your Library."],
            ["Reminders and snooze", "Snooze a tab until tomorrow morning, or get a reminder the next time you open a space."],
            ["A focus timer", "25 or 50 minutes in one space, with the others shut until it ends."],
            ["Citations", "Copy the page as an APA or MLA reference, ready to paste."],
            ["Reader mode", "⌥⌘R strips an article to its words, with scripts off."],
            ["Click with the keyboard", "⌘J puts a letter on every link."],
          ],
        },
        {
          group: "Everything else works",
          items: [
            ["Chrome extensions", "Add them straight from the Chrome Web Store, and they keep themselves up to date."],
            ["Netflix and Spotify", "Protected video and music play, with picture-in-picture when you switch tabs."],
            ["Find anything again", "⌘T searches your open tabs and history. The archive keeps every tab that was tidied away."],
            ["Sync without an account", "Your spaces and pinned tabs follow you through your own iCloud Drive or Google Drive."],
            ["For developers", "JSON opens as a tree, and ⌘T finds the servers running on localhost."],
            ["Bring your Setup along", "Export it, share it, or keep it in a synced folder. Import someone else's in one click."],
          ],
        },
      ],
    },
    trust: {
      title: "What Cairn won't do.",
      body: "There's no Cairn account and no Cairn server, so there's nothing to send your browsing to.",
      items: [
        "No telemetry or crash reports. Sync only through your own iCloud Drive or Google Drive, and only if you turn it on.",
        "No history leaving your computer. On Mac and Windows, cookies are encrypted with a key your system keeps.",
        "No search suggestions until you turn them on.",
        "Three requests of its own carry nothing about you: Google's Widevine module, Ghostery's ad-block lists and a twice-daily check with GitHub for a new version. When a space is signed in to Google, Cairn also asks Google which account it is, to show it by the space.",
      ],
    },
    footer: { licence: "Cairn Browser is free, open-source software under the MIT licence.", github: "GitHub", problem: "Report a problem", privacy: "Privacy", terms: "Terms", pause: "Pause animations", play: "Play animations" },
    demos: {
      spaces: ["Weekdays at 9, School comes up on its own.", "After 5, Personal, signed in as you.", "Work keeps its own logins, cookies and inbox."],
      notes: ["Notes float over the page you're on.", "The clock stamps the moment in the video.", "Slide it down to see the page through your notes."],
      tidy: ["Five tabs open since yesterday.", "Untouched for 12 hours, they tidy themselves away.", "Nothing's lost: the Library keeps them."],
      style: "saved, applied",
    },
    look: {
      title: "Make this page yours",
      body: "The same choices Cairn gives you. This page changes as you pick; nothing is saved.",
      theme: "Appearance",
      themes: { system: "System", light: "Light", dark: "Dark" },
      accent: "Accent",
      corners: "Corners",
      radii: { square: "Square", soft: "Soft", round: "Round" },
      font: "Font",
      fonts: { system: "System", rounded: "Rounded", mono: "Mono" },
      language: "Language",
      reset: "Reset to Classic",
      close: "Close",
      file: "In Cairn, that's these lines of your Setup file:",
      note: "In the app, Language lives in Settings.",
    },
  },
  es: {
    skip: "Ir al contenido",
    nav: { features: "Funciones", customize: "Hazlo tuyo", sections: "Secciones de esta página" },
    hero: {
      a: "Un navegador que ",
      swipe: "haces a tu manera",
      b: ".",
      body: "Elige los colores, las formas, la letra, la disposición y el idioma. Empieza con un estilo base y cambia lo que quieras en Ajustes o en un archivo que se lee fácil.",
      try: "Pruébalo en esta página",
      scroll: "Baja para ver lo que hace",
      arc: "¿Vienes de Arc? Cairn lee los archivos que Arc dejó en tu computadora y trae tus espacios, pestañas fijadas y carpetas.",
      arcLink: "Mira cómo",
    },
    install: {
      button: { mobile: "Descárgalo para tu computadora", any: "Ver las descargas", soon: (s) => `Pronto para ${s}`, get: (s) => `Instalar para ${s}` },
      note: {
        mobile: "Cairn para iPhone y Android está en camino a la App Store y Google Play.",
        any: "Gratis y de código abierto, para Mac, Windows y Linux.",
        soon: "La primera versión pública está en camino. Sigue el repositorio en GitHub para enterarte cuando salga.",
        version: (v, size) => `Versión ${v}, ${size}.`,
        free: "Gratis y de código abierto.",
      },
      otherMac: "¿Otra Mac u otra computadora?",
      other: "Otras computadoras",
      title: "Instala Cairn en tu computadora.",
      mine: "Tu computadora",
      download: (f) => `Descargar ${f}`,
      checking: (f) => `${f}, revisando…`,
      soonFile: (f) => `${f}, pronto`,
      firstTitle: "La primera vez que lo abres",
      firstBody: "Estas primeras versiones todavía no están firmadas, así que tu computadora pregunta una vez antes de abrir Cairn.",
      stepsFor: "Mostrar los pasos para",
      firstOn: (os) => `Primera vez en ${os}`,
      phone: "¿Desde el teléfono? Cairn para iPhone y Android abre los espacios que sincroniza tu computadora, y está en camino a la App Store y Google Play.",
      builds: {
        "mac-arm": { name: "Mac con Apple silicon", detail: "M1 o posterior, o sea casi todas las Mac desde 2021.", short: "Mac (Apple silicon)" },
        "mac-intel": { name: "Mac con Intel", detail: "Mac más antiguas con procesador Intel, con macOS 12 o posterior.", short: "Mac (Intel)" },
        windows: { name: "Windows", detail: "Windows 10 y 11 de 64 bits.", short: "Windows" },
        linux: { name: "Linux", detail: "64 bits. El .deb para Ubuntu y Debian, el AppImage para el resto.", short: "Linux" },
      },
      steps: {
        mac: {
          title: "Mac",
          steps: [
            "Abre el .dmg descargado y arrastra Cairn a Aplicaciones.",
            "Abre Cairn. macOS dice que no puede verificar al desarrollador.",
            "En Ajustes del Sistema, Privacidad y seguridad, baja y haz clic en Abrir igualmente. Solo se hace una vez.",
          ],
        },
        windows: {
          title: "Windows",
          steps: ["Abre el instalador descargado.", "Windows dice que protegió tu PC. Haz clic en Más información y luego en Ejecutar de todas formas. Solo se hace una vez."],
        },
        linux: {
          title: "Linux",
          steps: ["Para el .deb, ábrelo con tu instalador de programas, o ejecuta sudo apt install ./Cairn-linux-amd64.deb.", "Para el AppImage, márcalo como ejecutable (chmod +x) y ábrelo."],
        },
      },
    },
    exploded: {
      title: "Desármalo.",
      body: "Cada capa de la ventana sale de una línea de tu archivo de Setup. Cambia la línea y el navegador la sigue.",
      layers: ["La barra lateral: espacios, pestañas fijadas, carpetas y favoritos.", "Cada página, ya sin anuncios ni rastreadores.", "Ajustes por sitio: zoom, estilos, anuncios sí o no.", "El marco de todo: color, esquinas y densidad."],
    },
    features: [
      { id: "spaces", tag: "Espacios", title: "La escuela, el trabajo y tú, cada uno con su cuenta.", body: "Cada espacio tiene su propia cuenta de Google, sus sesiones, pestañas y carpetas. Dale un horario y Escuela aparece a las 9 entre semana, Personal después de las 5." },
      { id: "peek", tag: "Vista previa", title: "Los enlaces se abren primero en una tarjeta.", body: "Haz clic en un enlace de un correo, un chat o una pestaña fijada y se abre encima de lo que estabas haciendo. Guárdalo como pestaña, o ciérralo y no queda nada." },
      { id: "notes", tag: "Notas", title: "Notas que flotan sobre la página.", body: "Toma notas al lado de una clase sin salir de ella. Marca el momento del video, agrega una captura y vuelve las notas transparentes. Guarda el cuaderno en Markdown o PDF." },
      { id: "split", tag: "Vista dividida", title: "Dos pestañas, una al lado de la otra.", body: "Lee tus fuentes mientras escribes. Haz clic en un lado y pasa a ser la pestaña activa, así la dirección, los atajos y la búsqueda te siguen." },
      { id: "watch", tag: "Vigilar", title: "Entérate en cuanto cambia una página.", body: "Vigila una lista de espera, un precio o el portal de notas. Cairn lo revisa hasta cada 5 minutos, con la sesión de ese espacio, y te dice qué cambió." },
      { id: "tidy", tag: "Orden solo", title: "Pestañas que se ordenan solas.", body: "Las pestañas que no tocas en 12 horas pasan solas al archivo. Las fijadas y las carpetas se quedan, y la Biblioteca guarda todo lo que se ordenó." },
      { id: "ads", tag: "Sin anuncios", title: "Páginas sin el desorden.", body: "Los anuncios y rastreadores se bloquean antes de cargar, con el motor de Ghostery incluido. Si un sitio se rompe, desactiva el bloqueo solo para ese sitio." },
      {
        id: "import",
        tag: "Cambiarte",
        title: "Trae tu navegador contigo.",
        body: "Marcadores e historial de Chrome, Brave, Edge, Vivaldi, Opera, Firefox y Safari. De Arc, también tus espacios, pestañas fijadas y carpetas. Cairn solo lee los archivos del otro navegador.",
        note: "Arc dejó de abrir el 22 de diciembre de 2026, pero sus archivos siguen en tu Mac o PC. Cairn los lee sin abrir Arc, así que también llegan las reglas de Air Traffic Control, las pestañas archivadas y los marcadores. Sus contraseñas guardadas van a un archivo para tu gestor de contraseñas, y sus extensiones se pueden volver a agregar desde la Chrome Web Store. Arc es una marca de The Browser Company. Cairn es independiente y no tiene relación con ella.",
      },
    ],
    more: {
      title: "Tiene mucho más.",
      body: "Todo desde el primer día, sin crear una cuenta y sin pagar nada.",
      groups: [
        {
          group: "Hazlo tuyo",
          items: [
            ["Cinco estilos para empezar", "Clásico, Mínimo, Estudiante, Desarrollador y Solo teclado. Después cambia cualquier parte."],
            ["Color, claro y contraste", "Cualquier color de acento, un tono para cada espacio, claro u oscuro o según tu computadora, y un modo de alto contraste."],
            ["Formas, tamaño y letra", "Esquinas rectas, suaves o redondas. Compacto, cómodo o grande. La letra del sistema, una redondeada o monoespaciada."],
            ["Disposición", "La barra lateral a cualquier lado u oculta hasta que la buscas, favoritos en cuadrícula o en lista, espacios como íconos o nombres."],
            ["English o Español", "Cada menú, ajuste y mensaje, en cualquiera de los dos idiomas."],
            ["Tus reglas para cada sitio", "Tus propios estilos, zoom y bloqueo de anuncios por sitio, y cada atajo cambiado a tu gusto."],
          ],
        },
        {
          group: "Tus espacios",
          items: [
            ["Sitios que saben su espacio", "Manda github.com a Trabajo y sus enlaces se abren ahí desde cualquier lado."],
            ["Elige varias, muévelas todas", "⌘-clic o ⇧-clic en pestañas y carpetas, y muévelas a otro espacio o a una carpeta nueva, o ciérralas todas."],
            ["Desliza entre espacios", "Dos dedos hacia el costado sobre la barra lateral."],
            ["Un espacio privado", "⇧⌘N. Sus pestañas, cookies e historial nunca se guardan."],
            ["Cerrar sesión al salir", "Haz que cualquier cuenta olvide sus sesiones cada vez que cierras Cairn."],
            ["Tamaño de letra por espacio", "Más grande en Escuela, más chico en Trabajo, una sola vez."],
          ],
        },
        {
          group: "Para hacer las cosas",
          items: [
            ["Capturas", "Arrastra sobre una parte de la página para copiarla como imagen. Queda en tu Biblioteca."],
            ["Recordatorios y posponer", "Pospón una pestaña hasta mañana por la mañana, o recibe un aviso la próxima vez que abras un espacio."],
            ["Un temporizador de enfoque", "25 o 50 minutos en un espacio, con los demás cerrados hasta que termine."],
            ["Citas", "Copia la página como referencia APA o MLA, lista para pegar."],
            ["Modo lectura", "⌥⌘R deja un artículo solo con sus palabras, sin scripts."],
            ["Clic con el teclado", "⌘J pone una letra en cada enlace."],
          ],
        },
        {
          group: "Todo lo demás funciona",
          items: [
            ["Extensiones de Chrome", "Agrégalas directo desde la Chrome Web Store, y se mantienen actualizadas solas."],
            ["Netflix y Spotify", "El video y la música protegidos se reproducen, con imagen en imagen cuando cambias de pestaña."],
            ["Encuentra todo otra vez", "⌘T busca en tus pestañas abiertas y tu historial. El archivo guarda cada pestaña que se ordenó."],
            ["Sincroniza sin cuenta", "Tus espacios y pestañas fijadas te siguen por tu propio iCloud Drive o Google Drive."],
            ["Para desarrolladores", "El JSON se abre como árbol, y ⌘T encuentra los servidores que corren en localhost."],
            ["Lleva tu Setup contigo", "Expórtalo, compártelo o guárdalo en una carpeta sincronizada. Importa el de otra persona con un clic."],
          ],
        },
      ],
    },
    trust: {
      title: "Lo que Cairn no hace.",
      body: "No hay cuenta de Cairn ni servidor de Cairn, así que no hay adónde mandar lo que navegas.",
      items: [
        "Nada de telemetría ni informes de errores. La sincronización va solo por tu propio iCloud Drive o Google Drive, y solo si la activas.",
        "Tu historial no sale de tu computadora. En Mac y Windows, las cookies se cifran con una clave que guarda tu sistema.",
        "Sin sugerencias de búsqueda hasta que las actives.",
        "Tres solicitudes propias no llevan nada sobre ti: el módulo Widevine de Google, las listas de bloqueo de Ghostery y una consulta dos veces al día a GitHub por una versión nueva. Cuando un espacio tiene sesión de Google, Cairn también le pregunta a Google qué cuenta es, para mostrarla junto al espacio.",
      ],
    },
    footer: { licence: "Cairn Browser es software libre y de código abierto, con licencia MIT.", github: "GitHub", problem: "Reportar un problema", privacy: "Privacidad", terms: "Términos", pause: "Pausar animaciones", play: "Reanudar animaciones" },
    demos: {
      spaces: ["Entre semana a las 9, Escuela aparece sola.", "Después de las 5, Personal, con tu cuenta.", "Trabajo tiene sus propias sesiones, cookies y correo."],
      notes: ["Las notas flotan sobre la página en la que estás.", "El reloj marca el momento del video.", "Bájalo para ver la página a través de tus notas."],
      tidy: ["Cinco pestañas abiertas desde ayer.", "Sin tocarlas por 12 horas, se ordenan solas.", "No se pierde nada: la Biblioteca las guarda."],
      style: "guardado, aplicado",
    },
    look: {
      title: "Haz tuya esta página",
      body: "Las mismas opciones que te da Cairn. La página cambia mientras eliges; no se guarda nada.",
      theme: "Apariencia",
      themes: { system: "Sistema", light: "Claro", dark: "Oscuro" },
      accent: "Acento",
      corners: "Esquinas",
      radii: { square: "Rectas", soft: "Suaves", round: "Redondas" },
      font: "Letra",
      fonts: { system: "Sistema", rounded: "Redondeada", mono: "Mono" },
      language: "Idioma",
      reset: "Volver a Clásico",
      close: "Cerrar",
      file: "En Cairn, son estas líneas de tu archivo de Setup:",
      note: "En la app, el idioma está en Ajustes.",
    },
  },
};
