import React from 'react';
import { Block } from '../types';
import { slugify } from '../parser';

export const BlockRenderer: React.FC<{ block: Block }> = ({ block }) => {
  switch (block.type) {
    case 'p':
      return <p>{block.text}</p>;
    case 'h3':
      return <h3 id={`sec-${slugify(block.text)}`}>{block.text}</h3>;
    case 'quote':
      return (
        <blockquote>
          <p>{block.text}</p>
        </blockquote>
      );
    case 'sig': {
      let sigText = block.text;
      if (/zeid\s+madi/i.test(sigText) && !/zeid\s+yazid/i.test(sigText)) {
        sigText = 'Zeid Yazid Fuad Al Madi';
      }
      sigText = sigText.replace(/^arch\.?\s*/i, '');
      return <p className="sig">{sigText}</p>;
    }
    case 'list':
      return (
        <ul>
          {block.items.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      );
    case 'diagram':
      return (
        <figure>
          <img src={block.src.startsWith('/') || block.src.startsWith('http') ? block.src : '/' + block.src} alt="Three systems diagram" />
        </figure>
      );
    case 'table':
      return (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                {block.headers.map((h, idx) => (
                  <th key={idx}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return null;
  }
};
