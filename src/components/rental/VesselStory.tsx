import type { VesselDescriptionBlock } from "@/data/types";
import type { Language } from "@/data/locale";
import { showcaseText } from "@/data/showcase-copy";
import { Photo } from "../Photo";

export function VesselStory({ blocks, language }: { blocks: VesselDescriptionBlock[]; language: Language }) {
  const translate = (text: string) => showcaseText(text, language);
  const own = (en?: string, zh?: string) => { const value = language === "en" ? en : language === "zh" ? zh : undefined; return value?.trim() ? value : undefined; };
  return (
    <div className="vessel-story grid">
      {blocks.map((block, index) => {
        const title = own(block.titleEn, block.titleZh) ?? (block.title && translate(block.title));
        const text = own(block.textEn, block.textZh);
        return <section className="vessel-story__block grid" key={index}>
          {block.photo && <Photo src={block.photo} label={title} sizes="(max-width: 860px) 90vw, 46vw" />}
          <div className="vessel-story__body">
            {title && <h2 className="vessel-section-title">{title}</h2>}
            {(text ?? block.text)?.split(/\r?\n\s*\r?\n/).map((paragraph, part) => <p key={part}>{text ? paragraph : translate(paragraph)}</p>)}
            {block.table && (
              <div className="vessel-story__table max-w-full overflow-auto">
                <table>
                  <thead><tr>{block.table[0].map((cell, cellIndex) => <th key={cellIndex} scope="col">{translate(cell)}</th>)}</tr></thead>
                  <tbody>{block.table.slice(1).map((row, rowIndex) => (
                    <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{translate(cell)}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        </section>;
      })}
    </div>
  );
}
