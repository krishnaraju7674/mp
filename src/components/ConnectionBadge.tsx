import React from 'react';

interface ConnectionBadgeProps {
  mode: 'live' | 'demo' | 'checking';
}

export const ConnectionBadge: React.FC<ConnectionBadgeProps> = () => {
  // Completely hidden / disabled popup
  return null;
};
