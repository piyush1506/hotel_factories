'use client';

import React from 'react';
import { AppProvider } from '../../context/AppContext';
import App from '../../components/App';

export default function HotelierPage() {
  return (
    <AppProvider initialScreen="hotelier">
      <App />
    </AppProvider>
  );
}
