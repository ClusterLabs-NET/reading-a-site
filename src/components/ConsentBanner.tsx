import React from 'react';
import { setConsent, ConsentChoice } from '../utils/analytics';

/** Shown only to visitors in the EU, EEA, UK and Switzerland until they choose. */
export const ConsentBanner: React.FC<{ onDone: (choice: ConsentChoice) => void; onOpenPrivacy: () => void }> = ({
  onDone,
  onOpenPrivacy,
}) => {
  const choose = (c: ConsentChoice) => {
    setConsent(c);
    onDone(c);
  };
  return (
    <div className="consent" role="region" aria-label="Analytics choice">
      <p>
        This site uses Google Analytics to see how the book is read. No ads, no personal details.{' '}
        <button type="button" className="consent-link" onClick={onOpenPrivacy}>
          Privacy
        </button>
      </p>
      <div className="consent-actions">
        <button type="button" onClick={() => choose('denied')}>
          Decline
        </button>
        <button type="button" className="primary" onClick={() => choose('granted')}>
          Allow
        </button>
      </div>
    </div>
  );
};
