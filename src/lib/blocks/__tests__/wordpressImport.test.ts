// Markup taki, jaki naprawdę zapisuje WordPress 6.x (eksport WXR, schowek
// edytora) i jaki oddaje jego strona (import z API WordPress.com). Każdy
// przypadek pilnuje, że treść wpisu nie znika po cichu.
import { describe, expect, it } from "vitest";
import { parseGutenberg } from "@/lib/blocks/gutenberg";
import { htmlToBlocks } from "@/lib/blocks/htmlBlocks";
import type { Block } from "@/lib/blocks/types";

const parse = (html: string) =>
  parseGutenberg(html).blocks.map(({ type, data }): Pick<Block, "type" | "data"> => ({
    type,
    data,
  }));
const types = (html: string) => parse(html).map((block) => block.type);

describe("listy z WordPressa 6.1+", () => {
  it("pozycje wp:list-item, podlista i numeracja zostają jedną listą", () => {
    const html = `<!-- wp:list {"ordered":true,"start":3} -->
<ol start="3" class="wp-block-list"><!-- wp:list-item -->
<li>Pierwszy <strong>punkt</strong></li>
<!-- /wp:list-item -->

<!-- wp:list-item -->
<li>Drugi z <a href="/x">linkiem</a><!-- wp:list -->
<ul class="wp-block-list"><!-- wp:list-item -->
<li>Podpunkt</li>
<!-- /wp:list-item --></ul>
<!-- /wp:list --></li>
<!-- /wp:list-item -->

<!-- wp:list-item -->
<li>Trzeci &amp; ostatni</li>
<!-- /wp:list-item --></ol>
<!-- /wp:list -->`;
    expect(parse(html)).toEqual([
      {
        type: "list",
        data: {
          ordered: true,
          items: [
            "Pierwszy <strong>punkt</strong>",
            'Drugi z <a href="/x">linkiem</a>',
            "Podpunkt",
            "Trzeci & ostatni",
          ],
          levels: [1, 1, 2, 1],
          itemsOrdered: [true, true, false, true],
          start: 3,
        },
      },
    ]);
  });
});

describe("osadzone filmy", () => {
  const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

  it("blok Osadź z edytora zachowuje adres i podpis", () => {
    const html = `<!-- wp:embed {"url":"${url}","type":"video","providerNameSlug":"youtube","responsive":true,"className":"wp-embed-aspect-16-9 wp-has-aspect-ratio"} -->
<figure class="wp-block-embed is-type-video is-provider-youtube wp-block-embed-youtube"><div class="wp-block-embed__wrapper">
${url}
</div><figcaption class="wp-element-caption">Podpis <em>filmu</em></figcaption></figure>
<!-- /wp:embed -->`;
    expect(parse(html)).toEqual([
      { type: "embed", data: { url, provider: "youtube", html: "" } },
      { type: "paragraph", data: { html: "Podpis <em>filmu</em>" } },
    ]);
  });

  it("wyrenderowana strona WordPress.com oddaje ramkę, a nie sam podpis", () => {
    const html = `<p>Przed</p>
<figure class="wp-block-embed is-type-video is-provider-youtube"><div class="wp-block-embed__wrapper">
<span class="embed-youtube" style="text-align:center; display: block;"><iframe class="youtube-player" width="640" height="360" src="https://www.youtube.com/embed/dQw4w9WgXcQ?version=3&#038;rel=1" allowfullscreen="true"></iframe></span>
</div><figcaption class="wp-element-caption">Podpis filmu</figcaption></figure>
<p>Po</p>`;
    const blocks = parse(html);
    expect(blocks.map((block) => block.type)).toEqual([
      "paragraph",
      "embed",
      "paragraph",
      "paragraph",
    ]);
    expect(blocks[1].data.url).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ?version=3&rel=1");
    expect(blocks[2].data.html).toBe("Podpis filmu");
  });

  it("pliki wideo i audio z podpisem", () => {
    const html = `<figure class="wp-block-video"><video controls loop poster="/p.jpg" src="/v.mp4"></video><figcaption>Wykład</figcaption></figure>
<figure class="wp-block-audio"><audio controls><source src="/a.mp3" type="audio/mpeg"></audio></figure>`;
    expect(parse(html)).toEqual([
      { type: "video", data: { url: "/v.mp4", caption: "Wykład", loop: true, poster: "/p.jpg" } },
      { type: "audio", data: { url: "/a.mp3", caption: "" } },
    ]);
  });

  it("post z X i ramka w kodzie HTML stają się osadzeniami", () => {
    const tweet = `<figure class="wp-block-embed"><div class="wp-block-embed__wrapper"><blockquote class="twitter-tweet"><p>Treść <a href="https://t.co/x">t.co</a></p>&mdash; NES (@nes) <a href="https://twitter.com/nes/status/123?ref=1">1 maja</a></blockquote><script async src="https://platform.twitter.com/widgets.js"></script></div></figure>`;
    expect(parse(tweet)).toEqual([
      {
        type: "embed",
        data: { url: "https://twitter.com/nes/status/123?ref=1", provider: "iframe", html: "" },
      },
    ]);
    const custom =
      '<!-- wp:html --><p>Mapa:</p><iframe src="https://e.infogram.com/abcd1234"></iframe><!-- /wp:html -->';
    expect(types(custom)).toEqual(["paragraph", "embed"]);
  });
});

describe("przyciski i treść klasyczna", () => {
  const button = (label: string, href: string, outline = false) =>
    `<!-- wp:button${outline ? ' {"className":"is-style-outline"}' : ""} -->
<div class="wp-block-button${outline ? " is-style-outline" : ""}"><a class="wp-block-button__link wp-element-button" href="${href}">${label}</a></div>
<!-- /wp:button -->`;

  it("dwa przyciski mają swoje etykiety i adresy", () => {
    const html = `<!-- wp:buttons {"layout":{"type":"flex","justifyContent":"center"}} -->
<div class="wp-block-buttons">${button("Zapisz się", "/a")}

${button("Program &amp; goście", "/b", true)}</div>
<!-- /wp:buttons -->`;
    expect(parse(html)).toEqual([
      {
        type: "buttons",
        data: {
          items: [
            { label: "Zapisz się", href: "/a", variant: "default" },
            { label: "Program & goście", href: "/b", variant: "outline" },
          ],
          align: "center",
        },
      },
    ]);
  });

  it("przyciski z wyrenderowanej strony też zostają przyciskami", () => {
    const html =
      '<div class="wp-block-buttons"><div class="wp-block-button"><a class="wp-block-button__link" href="/a">Zapisz się</a></div></div>';
    expect(parse(html)).toEqual([
      { type: "button", data: { label: "Zapisz się", href: "/a", variant: "default" } },
    ]);
  });

  it("HTML między blokami i po ostatnim bloku zostaje we wpisie", () => {
    const html = `Wstęp klasyczny.

Drugi akapit <b>klasyczny</b>.
<!-- wp:heading --><h2 class="wp-block-heading">Blok</h2><!-- /wp:heading -->
<h3>Klasyczny śródtytuł</h3>
<p>Akapit poza blokiem</p>
<!--more-->
<!-- wp:paragraph --><p>Koniec</p><!-- /wp:paragraph -->
Dopisek`;
    expect(parse(html).map(({ type, data }) => [type, data.html ?? data.text])).toEqual([
      ["paragraph", "Wstęp klasyczny."],
      ["paragraph", "Drugi akapit <b>klasyczny</b>."],
      ["heading", "Blok"],
      ["heading", "Klasyczny śródtytuł"],
      ["paragraph", "Akapit poza blokiem"],
      ["paragraph", "Koniec"],
      ["paragraph", "Dopisek"],
    ]);
  });

  it("wyrównanie akapitu i nagłówka przechodzi do ustawień bloku", () => {
    const html = `<!-- wp:paragraph {"align":"center"} --><p class="has-text-align-center">Środek</p><!-- /wp:paragraph -->
<!-- wp:heading {"textAlign":"right"} --><h2 class="wp-block-heading has-text-align-right">Prawo</h2><!-- /wp:heading -->`;
    expect(parseGutenberg(html).blocks.map((block) => block.style)).toEqual([
      { align: "center" },
      { align: "right" },
    ]);
  });

  it("wyjustowany zostaje akapit, bo nagłówek nie ma takiego ustawienia", () => {
    const html = `<p style="text-align: justify">Tekst</p><h2 style="text-align: justify">Tytuł</h2>`;
    expect(htmlToBlocks(html).blocks.map((block) => block.style)).toEqual([
      { align: "justify" },
      undefined,
    ]);
  });
});

describe("pozostałe bloki WordPressa", () => {
  it("encje w nagłówku stają się znakami, formatowanie zostaje bez kolorów źródła", () => {
    const heading = (html: string) =>
      parse(`<!-- wp:heading --><h2>${html}</h2><!-- /wp:heading -->`)[0].data.text;
    expect(heading("Tom &amp; Jerry &#8211; finał")).toBe("Tom & Jerry – finał");
    expect(heading('<strong><span style="font-weight:400">Cały</span></strong>')).toBe("Cały");
    expect(heading("Raport <em>Foresight</em>")).toBe("Raport <em>Foresight</em>");
  });

  it("kod, tekst preformatowany i wiersz zachowują podział wierszy", () => {
    const html = `<!-- wp:code --><pre class="wp-block-code"><code lang="ts" class="language-ts">if (a &lt; b) {
  run();
}</code></pre><!-- /wp:code -->
<!-- wp:preformatted --><pre class="wp-block-preformatted">kol 1   kol 2<br>1       2</pre><!-- /wp:preformatted -->
<!-- wp:verse --><pre class="wp-block-verse">Litwo!
  Ojczyzno moja</pre><!-- /wp:verse -->`;
    expect(parse(html)).toEqual([
      {
        type: "code",
        data: { code: "if (a < b) {\n  run();\n}", lang: "ts", language: "ts" },
      },
      { type: "preformatted", data: { text: "kol 1   kol 2\n1       2" } },
      { type: "verse", data: { text: "Litwo!\n  Ojczyzno moja" } },
    ]);
  });

  it("obraz zachowuje link, wyrównanie i źródło z podpisu", () => {
    const html = `<!-- wp:image {"id":7,"linkDestination":"custom","align":"right"} -->
<figure class="wp-block-image alignright"><a href="https://example.com/raport"><img src="/a.jpg" alt="Wykres" class="wp-image-7"/></a><figcaption class="wp-element-caption">Fot. <a href="https://foto.example/jan">Jan Kowalski</a></figcaption></figure>
<!-- /wp:image -->`;
    expect(parse(html)[0].data).toEqual({
      url: "/a.jpg",
      alt: "Wykres",
      caption: "Fot. Jan Kowalski",
      href: "https://example.com/raport",
      source: "Jan Kowalski",
      sourceUrl: "https://foto.example/jan",
      align: "right",
    });
  });

  it("obraz w samym akapicie (edytor klasyczny) nie przepada", () => {
    expect(parse('<p><a href="/x"><img src="/a.jpg" alt="A"></a></p>')[0]).toEqual({
      type: "image",
      data: { url: "/a.jpg", alt: "A", caption: "", href: "/x" },
    });
  });

  it("galeria bez podpisów zostaje galerią, a podpisana - obrazami z podpisem", () => {
    const image = (name: string, caption = "") =>
      `<!-- wp:image {"id":1} --><figure class="wp-block-image"><img src="/${name}.jpg" alt=""/>${
        caption && `<figcaption class="wp-element-caption">${caption}</figcaption>`
      }</figure><!-- /wp:image -->`;
    const gallery = (inner: string) =>
      `<!-- wp:gallery {"linkTo":"none"} --><figure class="wp-block-gallery has-nested-images columns-default is-cropped">${inner}<figcaption class="blocks-gallery-caption">Z konferencji</figcaption></figure><!-- /wp:gallery -->`;
    expect(types(gallery(image("a") + image("b")))).toEqual(["gallery", "paragraph"]);
    const captioned = parse(gallery(image("a", "Otwarcie") + image("b")));
    expect(captioned.map(({ type, data }) => [type, data.caption ?? data.html])).toEqual([
      ["image", "Otwarcie"],
      ["image", ""],
      ["paragraph", "Z konferencji"],
    ]);
  });

  it("okładka, media z tekstem, plik, odstęp i cytat wyróżniony mają własne bloki", () => {
    const html = `<!-- wp:cover {"url":"/tlo.jpg","dimRatio":60,"minHeight":420} -->
<div class="wp-block-cover"><span aria-hidden="true" class="wp-block-cover__background"></span><img class="wp-block-cover__image-background" alt="" src="/tlo.jpg"/><div class="wp-block-cover__inner-container"><!-- wp:paragraph --><p>Tytuł okładki</p><!-- /wp:paragraph --></div></div>
<!-- /wp:cover -->
<!-- wp:media-text {"mediaPosition":"right","mediaType":"image"} -->
<div class="wp-block-media-text has-media-on-the-right"><div class="wp-block-media-text__content"><!-- wp:paragraph --><p>Obok zdjęcia</p><!-- /wp:paragraph --></div><figure class="wp-block-media-text__media"><img src="/m.jpg" alt=""/></figure></div>
<!-- /wp:media-text -->
<!-- wp:file {"id":3,"href":"/r.pdf"} -->
<div class="wp-block-file"><a href="/r.pdf">Raport 2026</a><a href="/r.pdf" class="wp-block-file__button wp-element-button" download>Pobierz</a></div>
<!-- /wp:file -->
<!-- wp:spacer {"height":"64px"} --><div style="height:64px" aria-hidden="true" class="wp-block-spacer"></div><!-- /wp:spacer -->
<!-- wp:pullquote --><figure class="wp-block-pullquote"><blockquote><p>Zdanie<br>drugie</p><cite>Autorka</cite></blockquote></figure><!-- /wp:pullquote -->`;
    expect(parse(html)).toEqual([
      {
        type: "cover",
        data: { url: "/tlo.jpg", title: "Tytuł okładki", overlay: 60, minHeight: 420 },
      },
      {
        type: "media-text",
        data: { url: "/m.jpg", text: "Obok zdjęcia", mediaPosition: "right" },
      },
      { type: "file", data: { url: "/r.pdf", label: "Raport 2026", showButton: true } },
      { type: "spacer", data: { height: 64 } },
      { type: "pullquote", data: { text: "Zdanie\ndrugie", cite: "Autorka" } },
    ]);
  });

  it("okładka i media z bogatszą treścią oddają ją osobnymi blokami", () => {
    const html = `<!-- wp:cover {"url":"/t.jpg"} --><div class="wp-block-cover"><img class="wp-block-cover__image-background" src="/t.jpg"/><div><!-- wp:heading --><h2>Tytuł</h2><!-- /wp:heading --><!-- wp:paragraph --><p>Lid <a href="/x">z linkiem</a></p><!-- /wp:paragraph --></div></div><!-- /wp:cover -->
<!-- wp:media-text --><div class="wp-block-media-text"><figure class="wp-block-media-text__media"><img src="/m.jpg" alt=""/></figure><div><!-- wp:list --><ul><!-- wp:list-item --><li>a</li><!-- /wp:list-item --></ul><!-- /wp:list --></div></div><!-- /wp:media-text -->`;
    expect(types(html)).toEqual(["cover", "paragraph", "image", "list"]);
    expect(parse(html)[0].data.title).toBe("Tytuł");
  });

  it("szczegóły zachowują tytuł i treść, także z listą i filmem w środku", () => {
    const plain =
      '<!-- wp:details --><details class="wp-block-details"><summary>Pytanie</summary><!-- wp:paragraph --><p>Odpowiedź</p><!-- /wp:paragraph --></details><!-- /wp:details -->';
    expect(parse(plain)).toEqual([
      { type: "details", data: { summary: "Pytanie", body: "Odpowiedź" } },
    ]);
    const rich =
      '<details class="wp-block-details" open><summary>Więcej</summary><ul><li>a</li></ul><iframe src="https://player.vimeo.com/video/1"></iframe></details>';
    expect(parse(rich).map(({ type }) => type)).toEqual(["spoiler", "embed"]);
    expect(parse(rich)[0].data).toEqual({
      summary: "Więcej",
      html: "<ul><li>a</li></ul>",
      defaultOpen: true,
    });
  });

  it("akapity cytatu zostają osobnymi wierszami, a cytat z linkiem nie traci adresu", () => {
    const quote = (inner: string) =>
      parse(
        `<!-- wp:quote --><blockquote class="wp-block-quote"><!-- wp:paragraph -->${inner}<!-- /wp:paragraph --><cite>Jan</cite></blockquote><!-- /wp:quote -->`,
      )[0];
    expect(quote("<p>Jeden</p><p>Dwa</p>").data).toEqual({ text: "Jeden\nDwa", cite: "Jan" });
    const linked = quote('<p>Zob. <a href="/raport">raport</a></p>');
    expect(linked.type).toBe("html");
    expect(linked.data.html).toContain('href="/raport"');
  });

  it("blok wtyczki bez treści i blok synchronizowany są widoczne w edytorze", () => {
    const html = '<!-- wp:block {"ref":12} /-->\n<!-- wp:acme/form {"id":5} /-->';
    expect(parse(html).map(({ type, data }) => [type, data.html])).toEqual([
      ["html", '<!-- wp:block {"ref":12} /-->'],
      ["html", '<!-- wp:acme/form {"id":5} /-->'],
    ]);
  });

  it("film w blokach obcej wtyczki nie ginie razem z jej opakowaniem", () => {
    const html =
      '<!-- wp:acme/box --><div class="acme"><h3>Tytuł</h3><!-- wp:paragraph --><p>Tekst</p><!-- /wp:paragraph --><iframe src="https://youtu.be/dQw4w9WgXcQ"></iframe></div><!-- /wp:acme/box -->';
    expect(types(html)).toEqual(["heading", "paragraph", "embed"]);
  });
});

describe("odporność na uszkodzony HTML", () => {
  it.each([
    ["niedomknięte znaczniki", "<div><b>Tekst <p>akapit<ul><li>a<li>b", ["Tekst", "akapit"]],
    ["pusty iframe bez pary", '<iframe src="https://x.test/e"><p>po ramce</p>', ["po ramce"]],
    ["znak < w tekście", "<p>5 < 6 i 7 > 3</p>", ["5 < 6"]],
  ])("%s nie gubi tekstu", (_name, html, expected) => {
    const all = JSON.stringify(parse(html));
    for (const fragment of expected) expect(all).toContain(fragment);
  });

  it("długi wpis przetwarza się w czasie liniowym", () => {
    const item = '<!-- wp:paragraph --><p>Tekst <a href="/x">link</a></p><!-- /wp:paragraph -->\n';
    const started = performance.now();
    expect(parseGutenberg(item.repeat(4000)).blocks).toHaveLength(4000);
    expect(performance.now() - started).toBeLessThan(4000);
  });
});
