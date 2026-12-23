// Schowek z Dokumentów Google, Worda i stron www w kształcie, w jakim naprawdę
// przychodzi: z opakowaniem na całość, luźnym tekstem i mediami w środku list.
import { describe, expect, it } from "vitest";
import { plainTextToBlocks } from "@/lib/blocks/clipboard";
import { looksLikeRichPaste, parseWordHtml, parseWordInlineHtml } from "@/lib/blocks/wordPaste";

const paste = (html: string) => parseWordHtml(html).map(({ type, data }) => ({ type, data }));
const outline = (html: string) =>
  paste(html).map(({ type, data }) => [type, data.items ?? (data.html || data.text || data.url)]);

const span = (text: string, style = "font-weight:400;font-style:normal;text-decoration:none") =>
  `<span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;${style}">${text}</span>`;
const GOOGLE_DOCS = `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1f0c8a5e-7fff"><h1 dir="ltr" style="line-height:1.38;margin-top:20pt">${span("Nagłówek dokumentu")}</h1><p dir="ltr">${span("Gruby", "font-weight:700")}${span(" i zwykły tekst z ")}<a href="https://example.com/a" style="text-decoration:none;">${span("linkiem", "font-weight:400;text-decoration:underline")}</a></p><br /><p dir="ltr">${span("Drugi akapit")}</p><ul style="margin-top:0"><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation">${span("Jeden")}</p></li><ul><li dir="ltr" aria-level="2"><p dir="ltr" role="presentation">${span("Jeden.jeden")}</p></li></ul><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation">${span("Dwa")}</p></li></ul><div dir="ltr" align="left"><table style="border:none"><colgroup><col width="100"></colgroup><tbody><tr><td><p dir="ltr">${span("Kraj")}</p></td><td><p dir="ltr">${span("PKB")}</p></td></tr></tbody></table></div></b><br class="Apple-interchange-newline">`;

describe("Dokumenty Google", () => {
  it("nagłówek, akapity, lista zagnieżdżona i tabela są osobnymi blokami", () => {
    expect(outline(GOOGLE_DOCS)).toEqual([
      ["heading", "Nagłówek dokumentu"],
      [
        "paragraph",
        '<strong>Gruby</strong> i zwykły tekst z <a href="https://example.com/a">linkiem</a>',
      ],
      ["paragraph", "Drugi akapit"],
      ["list", ["Jeden", "Jeden.jeden", "Dwa"]],
      ["table", undefined],
    ]);
    const blocks = paste(GOOGLE_DOCS);
    expect(blocks[3].data.levels).toEqual([1, 2, 1]);
    expect(blocks[4].data.rows).toEqual([["Kraj", "PKB"]]);
  });

  it("w polu tekstu akapity i pozycje listy nie sklejają się w jedno słowo", () => {
    const inline = parseWordInlineHtml(GOOGLE_DOCS);
    expect(inline).toContain("Nagłówek dokumentu<br><strong>Gruby</strong>");
    expect(inline).toContain("Jeden<br>Jeden.jeden<br>Dwa");
  });

  it("fragment zdania z kilkoma formatowaniami to jeden akapit", () => {
    const html = `<b id="docs-internal-guid-2" style="font-weight:normal">${span("Raport ")}${span("NES", "font-weight:700")}${span(" 2026")}</b>`;
    expect(outline(html)).toEqual([["paragraph", "Raport <strong>NES</strong> 2026"]]);
  });
});

describe("Word", () => {
  it("dokument z nagłówkiem, akapitem i listą pozostaje rozdzielony", () => {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body lang=PL><!--StartFragment--><h2>Wst<span style='mso-spacerun:yes'></span>ęp</h2><p class=MsoNormal>Tekst <b>gruby</b><o:p></o:p></p><p class=MsoListParagraphCxSpFirst style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>·<span>&nbsp;</span></span><![endif]>Punkt</p><p class=MsoListParagraphCxSpLast style='mso-list:l0 level2 lfo1'><span style='mso-list:Ignore'>o<span>&nbsp;</span></span>Podpunkt</p><!--EndFragment--></body></html>`;
    expect(outline(html)).toEqual([
      ["heading", "Wstęp"],
      ["paragraph", "Tekst <strong>gruby</strong>"],
      ["list", ["Punkt", "Podpunkt"]],
    ]);
  });
});

describe("strona www", () => {
  it("luźny tekst między blokami nie znika, a formatowanie nie dzieli zdania", () => {
    const html =
      'Wstęp <b>gruby</b> i <a href="https://x.test">link</a><p>Akapit</p>dopisek<br><br>po przerwie';
    expect(outline(html)).toEqual([
      ["paragraph", 'Wstęp <strong>gruby</strong> i <a href="https://x.test">link</a>'],
      ["paragraph", "Akapit"],
      ["paragraph", "dopisek"],
      ["paragraph", "po przerwie"],
    ]);
  });

  it("ramka filmu staje się osadzeniem, także w akapicie i na liście", () => {
    const frame = (id: string) => `<iframe src="https://www.youtube.com/embed/${id}"></iframe>`;
    const html = `<p>Film: ${frame("aaaaaaaaaaa")}</p><ul><li>punkt ${frame("bbbbbbbbbbb")}</li></ul><figure>${frame("ccccccccccc")}<figcaption>Podpis</figcaption></figure>`;
    expect(outline(html)).toEqual([
      ["paragraph", "Film:"],
      ["embed", "https://www.youtube.com/embed/aaaaaaaaaaa"],
      ["list", ["punkt"]],
      ["embed", "https://www.youtube.com/embed/bbbbbbbbbbb"],
      ["embed", "https://www.youtube.com/embed/ccccccccccc"],
      ["paragraph", "Podpis"],
    ]);
    expect(looksLikeRichPaste(frame("aaaaaaaaaaa"))).toBe(true);
  });

  it("szczegóły zachowują tytuł osobno od treści", () => {
    expect(paste("<details><summary>Pytanie</summary><p>Odpowiedź</p></details>")).toEqual([
      { type: "details", data: { summary: "Pytanie", body: "Odpowiedź" } },
    ]);
  });

  it("obrazy z listy i tabeli wychodzą obok, z linkiem", () => {
    const image = '<a href="https://x.test/cel"><img src="https://x.test/a.png" alt="A"></a>';
    const [list, picture] = paste(`<ul><li>punkt ${image}</li></ul>`);
    expect(list.data.items).toEqual(["punkt"]);
    expect(picture.type).toBe("image");
    expect(picture.data).toMatchObject({ url: "https://x.test/a.png", href: "https://x.test/cel" });
  });

  it("cytat i tabela z linkami zostają bezpiecznym kodem HTML, bez utraty adresów", () => {
    const html =
      '<blockquote onclick="x()"><p>Zob. <a href="https://x.test/r">raport</a></p></blockquote>' +
      '<table><tr><td><a href="https://x.test/t">Kraj</a></td></tr></table>';
    const blocks = paste(html);
    expect(blocks.map((block) => block.type)).toEqual(["html", "html"]);
    expect(blocks[0].data.html).toContain('href="https://x.test/r"');
    expect(blocks[0].data.html).not.toContain("onclick");
    expect(blocks[1].data.html).toContain('href="https://x.test/t"');
  });

  it("akapity cytatu i lista definicji nie sklejają się", () => {
    const [quote, terms] = paste(
      "<blockquote><p>Jeden</p><p>Dwa</p></blockquote><dl><dt>PKB</dt><dd>Produkt</dd></dl>",
    );
    expect(quote.data.text).toBe("Jeden\nDwa");
    expect(terms.type).toBe("html");
    expect(terms.data.html).toContain("<dt>PKB</dt>");
  });

  it("karta w całości objęta linkiem nie traci adresu", () => {
    const [card] = paste('<a href="https://x.test/c"><h3>Tytuł</h3><p>Opis</p></a>');
    expect(card.type).toBe("html");
    expect(card.data.html).toContain('href="https://x.test/c"');
  });

  it("nagłówek zachowuje link i kursywę", () => {
    const [heading] = paste('<h3><b><a href="https://x.test">Raport</a> <i>NES</i></b></h3>');
    expect(heading.data.text).toBe('<a href="https://x.test">Raport</a> <em>NES</em>');
  });
});

describe("zwykły tekst", () => {
  it("wklejony kod osadzenia daje osadzenie, a inny kod zostaje tekstem", () => {
    const [embed] = plainTextToBlocks(
      '<iframe width="560" src="https://www.youtube.com/embed/dQw4w9WgXcQ" allowfullscreen></iframe>',
    );
    expect(embed.type).toBe("embed");
    expect(embed.data.url).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ");
    expect(plainTextToBlocks("<b>kod</b>")[0].data.html).toBe("&lt;b&gt;kod&lt;/b&gt;");
  });
});
