// Site-wide settings. Edit these, then run `npm run build`.
export default {
  name: "Cole Calfee",
  url: "https://colecalfee.com",
  description: "Cole Calfee: drawings, paintings, prints, photography, film and design.",
  email: "colecalfee@gmail.com",
  instagram: { handle: "@colecalfee", url: "https://www.instagram.com/colecalfee/" },
  location: "Nashville, Tennessee / North Georgia",
  // The line under the name on the homepage.
  place: "Cartersville, Georgia",
  // Journal on the homepage: the writing, on Substack (also linked from About).
  journal: "https://colecalfee.substack.com/",
  // The photograph on the homepage photograph study (C-0077). One still image, changed
  // by hand from time to time: point src at any published photograph (path from the
  // project root), give its alt text and its width / height. No carousel, no motion.
  homePhotograph: {
    src: "src/work/teton-valley-ranch/truck.jpg",
    alt: "Pickup truck crossing a vast ranch landscape",
    ratio: "3276 / 4095",
  },
  // The order of the discipline filter on the index.
  disciplines: ["Painting", "Illustration", "Photography", "Film", "Writing", "Direction", "Identity", "Web", "Editorial", "Music"],
  // The two colourways. "paper" is the default; a visitor's choice is kept in
  // localStorage under "colorway". Every colour on the site is one of these four.
  colorways: {
    paper: { label: "Ink on paper", bg: "#f8f8f6", fg: "#171717" },
    earth: { label: "Chalk on brown", bg: "#473930", fg: "#e9e1d6" },
  },
  // Cloudflare Web Analytics site token. Leave empty for no analytics.
  analyticsToken: "",
};
