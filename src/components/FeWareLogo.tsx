import React from 'react';

export const FeWareLogo: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="FeWare Engine"
  >
    <path
      d="M12,1.6 A10.4,10.4 0 1 1 11.99,1.6 Z M12,3.5 A8.5,8.5 0 1 0 12.01,3.5 Z"
      fill="currentColor"
      fillRule="evenodd"
    />
    <path
      d="M8.1,6.3 H16.8 L15.2,9.0 H10.8 V11.0 H14.8 L13.4,13.5 H10.8 V17.9 L8.1,16.4 Z"
      fill="currentColor"
    />
  </svg>
);
