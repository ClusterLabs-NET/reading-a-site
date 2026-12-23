import React, { useEffect } from 'react';
import { trackButtonClick } from '../utils/analytics';

interface InfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrivacy?: () => void;
}

export const InfoModal: React.FC<InfoModalProps> = ({ isOpen, onClose, onOpenPrivacy }) => {
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        trackButtonClick('close_project_documentation', { method: 'escape_key' });
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="info-modal-backdrop"
      onClick={() => {
        trackButtonClick('close_project_documentation', { method: 'backdrop' });
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-title"
    >
      <div className="info-modal" onClick={(e) => e.stopPropagation()}>
        <div className="info-modal-header">
          <h3 id="info-title">Project Documentation</h3>
          <button
            type="button"
            className="close-btn"
            onClick={() => {
              trackButtonClick('close_project_documentation', { method: 'close_button' });
              onClose();
            }}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="info-modal-body">
          <div className="subhead">About the Project</div>
          <p>
            Reading a Site is an open-access reference and diagnostic framework for understanding spatial contexts before intervening in them. It maps the relationships between human, built, and natural systems into a unified structure.
          </p>

          <div className="subhead">Purpose &amp; Scope</div>
          <p>
            Designed as an empirical toolkit for researchers, architects, and planners to structure fieldwork questions, measurable parameters, and evidence across 205 core subjects.
          </p>

          <div className="subhead">An Ongoing Initiative</div>
          <p>
            This is an ongoing, evolving project that will continue to expand with localized geographic datasets, empirical field observations, and scholarly contributions.
          </p>

          <div className="subhead">Authorship &amp; Publishing</div>
          <p>
            Authored by Zeid Yazid Fuad Al Madi and published by Cluster Labs.
          </p>
        </div>

        <div className="info-modal-footer">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <a
              href="https://clusterlabs.net"
              target="_blank"
              rel="noopener noreferrer"
              className="info-visit-btn"
              onClick={() =>
                trackButtonClick('visit_clusterlabs', { source: 'project_documentation_modal' })
              }
            >
              Visit clusterlabs.net →
            </a>
            <a
              href="/api/"
              target="_blank"
              rel="noopener noreferrer"
              className="info-visit-btn"
              onClick={() =>
                trackButtonClick('open_api_guide', { source: 'project_documentation_modal' })
              }
            >
              API &amp; LLM Integration →
            </a>
            {onOpenPrivacy && (
              <button
                type="button"
                className="info-visit-btn"
                onClick={() => {
                  trackButtonClick('open_privacy', { source: 'project_documentation_modal' });
                  onOpenPrivacy();
                }}
              >
                Privacy &amp; analytics
              </button>
            )}
          </div>
          <p className="info-rights">
            <img className="info-logo logo-dark" src="/cluster-labs-logo.svg" alt="" />
            <span>© 2026 Cluster Labs. All rights reserved.</span>
          </p>
        </div>
      </div>
    </div>
  );
};
