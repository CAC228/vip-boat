import type { VesselDescriptionBlock } from "@/data/types";
import { Photo } from "../Photo";

export function VesselStory({ blocks }: { blocks: VesselDescriptionBlock[] }) {
  return (
    <div className="vessel-story">
      {blocks.map((block, index) => (
        <section className="vessel-story__block" key={index}>
          {block.photo && <Photo src={block.photo} label={block.title} sizes="(max-width: 860px) 90vw, 46vw" />}
          <div className="vessel-story__body">
            {block.title && <h2 className="vessel-section-title">{block.title}</h2>}
            {block.text?.split(/\r?\n\s*\r?\n/).map((paragraph, part) => <p key={part}>{paragraph}</p>)}
            {block.table && (
              <div className="vessel-story__table">
                <table>
                  <thead><tr>{block.table[0].map((cell, cellIndex) => <th key={cellIndex} scope="col">{cell}</th>)}</tr></thead>
                  <tbody>{block.table.slice(1).map((row, rowIndex) => (
                    <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
