import React, { useEffect, useState } from 'react';
import { getEffectiveConsent, setConsent, ConsentChoice } from '../utils/analytics';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onChoice?: (choice: ConsentChoice) => void;
}

/** Short privacy note on the site's use of Google Analytics, with the visitor's analytics choice. */
export const PrivacyModal: React.FC<PrivacyModalProps> = ({ isOpen, onClose, onChoice }) => {
  const [choice, setChoice] = useState<ConsentChoice | null>(getEffectiveConsent());

  useEffect(() => {
    if (!isOpen) return;
    setChoice(getEffectiveConsent());
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const choose = (c: ConsentChoice) => {
    setConsent(c);
    setChoice(c);
    onChoice?.(c);
  };

  return (
    <div className="info-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="privacy-title">
      <div className="info-modal" onClick={(e) => e.stopPropagation()}>
        <div className="info-modal-header">
          <h3 id="privacy-title">Privacy and analytics</h3>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="info-modal-body">
          <div className="subhead">What is measured</div>
          <p>
            This site uses Google Analytics to understand how the book is read: which pages are opened, how long and
            how far they are read, searches, language switches, the kind of device and browser, the site you came
            from, and your approximate location (country and city).
          </p>

          <div className="subhead">What is not</div>
          <p>
            No names, email addresses or accounts are collected. There are no ads, no ad personalisation, and the data
            is not sold. Google Analytics does not store IP addresses.
          </p>

          <div className="subhead">In your browser</div>
          <p>
            A small record kept in your browser counts return visits. Google Analytics also sets its own cookies.
            Declining removes the record and stops analytics cookies.
          </p>

          <div className="subhead">Who handles it</div>
          <p>
            The data is processed by Google on behalf of Cluster Labs, under Google's terms, and kept for the period
            set in Cluster Labs' account.
          </p>
        </div>

        <div className="info-modal-footer">
          <p className="privacy-status">
            Analytics:{' '}
            <strong>{choice === 'denied' ? 'declined' : choice === 'granted' ? 'allowed' : 'not chosen yet'}</strong>
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="info-visit-btn" onClick={() => choose('granted')} aria-pressed={choice === 'granted'}>
              Allow analytics
            </button>
            <button type="button" className="info-visit-btn" onClick={() => choose('denied')} aria-pressed={choice === 'denied'}>
              Decline
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
