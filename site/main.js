// Download buttons that fit the visitor's computer, and the exploded view of the window.
const REPO = "manavpurswani/cairn-browser";
const RELEASES = `https://github.com/${REPO}/releases`;

function platform() {
  const p = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase();
  if (/android|iphone|ipad|ipod/.test(navigator.userAgent.toLowerCase())) return "mobile";
  if (p.includes("mac")) return "mac";
  if (p.includes("linux")) return "linux";
  if (p.includes("win")) return "windows";
  return "other";
}

async function setUpDownloads() {
  const primary = document.getElementById("dl-primary");
  const note = document.getElementById("dl-note");
  const other = document.getElementById("dl-other");
  const os = platform();
  let release = null;
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
    if (res.ok) release = await res.json();
  } catch {
    release = null;
  }
  if (!release) {
    primary.textContent = "Coming soon";
    primary.href = RELEASES;
    note.textContent = "The first public release is on its way. Watch the repository on GitHub to hear when it's out.";
    return;
  }
  const asset = (re) => release.assets.find((a) => re.test(a.name));
  const files = { mac: asset(/\.dmg$/i), deb: asset(/\.deb$/i), appimage: asset(/\.AppImage$/i) };
  const version = release.tag_name.replace(/^v/, "");
  const pick = os === "linux" ? files.deb : files.mac;
  if ((os === "mac" || os === "linux") && pick) {
    primary.textContent = os === "mac" ? "Download for Mac" : "Download for Linux (.deb)";
    primary.href = pick.browser_download_url;
    note.textContent = os === "mac" ? `Version ${version}. For Macs with Apple silicon (M1 or later).` : `Version ${version}. For 64-bit Linux.`;
  } else {
    primary.textContent = "All downloads";
    primary.href = release.html_url;
    note.textContent = os === "windows" ? `Version ${version} is for Mac and Linux. Windows comes later.` : `Version ${version}. Cairn runs on Mac and Linux computers.`;
  }
  const links = [
    [files.mac, "Mac (.dmg)"],
    [files.deb, "Linux (.deb)"],
    [files.appimage, "Linux (AppImage)"],
  ].filter(([f]) => f && f !== pick);
  if (links.length) {
    other.innerHTML = "";
    for (const [f, label] of links) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = f.browser_download_url;
      a.textContent = label;
      li.append(a);
      other.append(li);
    }
    other.hidden = false;
  }
}

/** Scroll takes the window apart: it starts assembled and flat, ends tilted with its layers apart. */
function setUpLayers() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !window.gsap || !window.ScrollTrigger) return; // CSS already shows the taken-apart state.
  gsap.registerPlugin(ScrollTrigger);
  const section = document.querySelector(".layers");
  const stack = document.querySelector(".stack");
  const z = { plate: 0, side: 70, pages: 140, preview: 240 };
  const items = [...document.querySelectorAll(".legend li")];
  const tl = gsap.timeline({
    defaults: { ease: "none" },
    scrollTrigger: { trigger: section, start: "top top", end: "+=140%", scrub: 0.4, pin: ".layers-pin" },
  });
  tl.fromTo(stack, { rotateX: 0, rotateZ: 0, scale: 1 }, { rotateX: 52, rotateZ: -28, scale: 0.82, duration: 1 }, 0);
  for (const [cls, depth] of Object.entries(z)) {
    tl.fromTo(`.stack .${cls}`, { z: 0 }, { z: depth, duration: 1 }, 0);
  }
  // Each legend line brightens as its layer separates; all are readable throughout.
  items.forEach((li, i) => tl.fromTo(li, { opacity: 0.45 }, { opacity: 1, duration: 0.25 }, 0.2 + i * 0.2));
}

setUpDownloads();
setUpLayers();
