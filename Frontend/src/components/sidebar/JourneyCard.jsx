import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { parseTimeToSeconds } from '../../utils/time';
import ItineraryNode from './ItineraryNode';

export default function JourneyCard({ journey, index, isActive, onSelect }) {
  const startTimeString = journey[0]?.DepartureTime;
  const endTimeString = journey[journey.length - 1]?.ArrivalTime;
  const transitLegs = journey.filter((step) => step.RouteId);
  const transferCount = Math.max(0, transitLegs.length - 1);
  const fromName = journey[0]?.FromStop;
  const toName = journey[journey.length - 1]?.ToStop;

  let startSec = parseTimeToSeconds(startTimeString);
  let endSec = parseTimeToSeconds(endTimeString);
  if (endSec < startSec) endSec += 86400;
  const durationMin = Math.round((endSec - startSec) / 60);

  return (
    <motion.div
      className={`journey-card ${isActive ? 'active' : ''}`}
      onClick={onSelect}
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04 }}
    >
      <div className="journey-card-inner">
        <div className="journey-summary-main">
          <div className="summary-header">
            <div className="time-range">
              <span className="t-start">{startTimeString?.slice(0, 5)}</span>
              <div className="t-arrow">→</div>
              <span className="t-end">{endTimeString?.slice(0, 5)}</span>
            </div>
            <div className="duration-pill">{durationMin} min</div>
          </div>
          <div className="summary-locations">
            <div className="loc-node">
              <div className="loc-marker origin" />
              <span className="loc-name">{fromName}</span>
            </div>
            <div className="loc-node">
              <div className="loc-marker destination" />
              <span className="loc-name">{toName}</span>
            </div>
          </div>
        </div>
        <div className="journey-route-preview">
          {transitLegs.map((step, sIdx) => {
            const isCarpool = step.Mode === 'carpool' || step.AgencyId === 'CARPOOL';
            return (
              <React.Fragment key={sIdx}>
                <div className={`route-pill ${isCarpool ? 'carpool' : ''}`}>
                  <span className={`route-code ${isCarpool ? 'carpool' : ''}`}>{step.RouteId}</span>
                  <span className="agency-code">{isCarpool ? 'Carpool' : (step.ToStopId.split(':')[0] || '')}</span>
                </div>
                {sIdx < transitLegs.length - 1 && <div className="transfer-dot" />}
              </React.Fragment>
            );
          })}
          <div className="transfer-summary">
            {transferCount === 0 ? 'Direct' : `${transferCount} Transfer${transferCount > 1 ? 's' : ''}`}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isActive && (
          <motion.div
            className="journey-details-drawer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
          >
            <div className="details-scroll-content">
              {journey.map((step, sIdx) => (
                <ItineraryNode
                  key={sIdx}
                  step={step}
                  isFirst={sIdx === 0}
                  isLast={sIdx === journey.length - 1}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
