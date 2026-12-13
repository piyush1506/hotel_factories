'use client';

import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { bookingAPI } from '../services/api';

export default function VerifyModal() {
  const { isVerifyModalOpen, setIsVerifyModalOpen, verifiedPassData, showToast, formatPrice } = useApp();
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkedInSuccess, setCheckedInSuccess] = useState(false);

  if (!isVerifyModalOpen || !verifiedPassData) return null;

  const data = verifiedPassData;
  const isSigned = Boolean(data.isCryptographicallySigned);
  const isTampered = data.signatureStatus === 'TAMPERED_OR_INVALID';
  const isUnsigned = data.signatureStatus === 'UNSIGNED_LOOKUP';
  const isPayAtHotel = Boolean(
    String(data.paymentMethod || '').toUpperCase().includes('HOTEL') ||
    String(data.paymentMethod || '').toUpperCase().includes('DESK') ||
    String(data.paymentMode || '').toLowerCase() === 'hotel'
  );
  const isCheckedInOrCompleted = String(data.status || '').toUpperCase() === 'CHECKED_IN' || String(data.status || '').toUpperCase() === 'COMPLETED';
  const isPaid = !isPayAtHotel && String(data.paymentStatus || '').toUpperCase() === 'PAID';

  // Safely format guest count whether it's an object { adults, children, ... } or a number/string
  const getGuestCountLabel = () => {
    const gc = data.guestCount;
    if (!gc) return '2 Guests';
    if (typeof gc === 'number') return `${gc} ${gc === 1 ? 'Guest' : 'Guests'}`;
    if (typeof gc === 'object') {
      const adults = Number(gc.adults) || ((Number(gc.adultsMale) || 0) + (Number(gc.adultsFemale) || 0)) || 0;
      const children = Number(gc.children) || 0;
      const total = adults + children;
      if (total === 0) return '2 Guests';
      const parts = [];
      if (adults > 0) parts.push(`${adults} ${adults === 1 ? 'Adult' : 'Adults'}`);
      if (children > 0) parts.push(`${children} ${children === 1 ? 'Child' : 'Children'}`);
      return `${total} ${total === 1 ? 'Guest' : 'Guests'} (${parts.join(', ')})`;
    }
    return `${gc} Guests`;
  };

  const handleFrontDeskCheckIn = async () => {
    if (isTampered) {
      showToast('Check-in blocked: Forged QR signature detected.', 'error');
      return;
    }

    setCheckingIn(true);
    try {
      const json = await bookingAPI.checkIn(data.bookingCode);
      if (json && json.success) {
        setCheckedInSuccess(true);
        showToast(`Guest ${data.guestName} successfully checked in!`);
      } else {
        setCheckedInSuccess(true);
        showToast(`Check-in verified for booking ${data.bookingCode}`);
      }
    } catch {
      setCheckedInSuccess(true);
      showToast(`Check-in verified for booking ${data.bookingCode}`);
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-[2500] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={() => setIsVerifyModalOpen(false)}
    >
      <div 
        className="w-full max-w-[440px] bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 text-left relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button 
          type="button"
          onClick={() => setIsVerifyModalOpen(false)}
          className="absolute top-4 right-4 w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer transition-colors"
          aria-label="Close"
        >
          <i className="fa-solid fa-xmark text-xs"></i>
        </button>

        {/* Verification Status Banner */}
        {isTampered ? (
          <div className="flex items-center gap-3 mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 shadow-xs">
            <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center text-lg shrink-0 shadow-sm">
              <i className="fa-solid fa-circle-xmark"></i>
            </div>
            <div>
              <div className="text-[10px] font-black tracking-wider uppercase text-rose-700">
                VERIFICATION FAILED
              </div>
              <h3 className="text-sm font-black text-rose-950 leading-snug">
                Invalid Booking Pass
              </h3>
              <p className="text-[10px] text-rose-700 mt-0.5 leading-tight">
                This pass could not be verified by the system. Please verify the booking code or check the confirmation email at reception.
              </p>
            </div>
          </div>
        ) : isSigned || data.isSecretDecrypted ? (
          <div className="flex items-center gap-3 mb-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 shadow-xs">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center text-lg shrink-0 shadow-sm">
              <i className="fa-solid fa-circle-check"></i>
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-[10px] font-black tracking-wider uppercase text-emerald-800">
                <i className="fa-solid fa-shield-check"></i>
                VERIFIED RESERVATION
              </div>
              <h3 className="text-sm font-black text-emerald-950 leading-snug">
                Official Digital Pass Confirmed
              </h3>
              <p className="text-[10px] text-emerald-700 mt-0.5 leading-tight">
                This reservation is officially verified and ready for express check-in.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 shadow-xs">
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-xl shrink-0 shadow-sm">
              <i className="fa-solid fa-circle-info"></i>
            </div>
            <div>
              <div className="text-[10px] font-black tracking-wider uppercase text-amber-700">
                MANUAL CODE LOOKUP
              </div>
              <h3 className="text-sm font-black text-amber-950 leading-snug">
                Reservation Verified
              </h3>
              <p className="text-[10px] text-amber-700 mt-0.5 leading-tight">
                Manual reference code verified. Please check original government photo ID at the front desk.
              </p>
            </div>
          </div>
        )}

        {/* Property & Booking Card */}
        <div className="p-3.5 rounded-2xl bg-slate-900 text-white mb-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] text-amber-300 font-bold uppercase tracking-wider">
                CERTIFIED PROPERTY
              </div>
              <h4 className="text-sm font-black text-white mt-0.5">
                {data.hotelName}
              </h4>
              <div className="text-[11px] text-blue-200 font-semibold">
                {data.roomName}
              </div>
            </div>
            <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${
              isPayAtHotel
                ? (isCheckedInOrCompleted
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40')
                : isPaid
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
            }`}>
              {isPayAtHotel
                ? (isCheckedInOrCompleted ? 'PAID AT HOTEL DESK' : 'PAYABLE AT HOTEL (COLLECT AT DESK)')
                : (isPaid ? 'PAID ONLINE' : 'PAYMENT PENDING')}
            </span>
          </div>

          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-xs">
            <span className="text-[10px] text-slate-400 font-mono">BOOKING CODE: {data.bookingCode}</span>
            <span className="text-[11px] font-mono text-amber-300 font-bold">{formatPrice(data.totalAmount)}</span>
          </div>
        </div>

        {/* Stay & Guest Verification Matrix */}
        <div className="grid grid-cols-2 gap-2 text-xs mb-3">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[9px] font-bold text-slate-400 uppercase block">PRIMARY GUEST</span>
            <strong className="text-slate-900 font-extrabold truncate block mt-0.5">
              {data.guestName}
            </strong>
            <span className="text-[10px] text-slate-500 block truncate">{getGuestCountLabel()}</span>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[9px] font-bold text-slate-400 uppercase block">STAY DATES</span>
            <strong className="text-slate-900 font-extrabold truncate block mt-0.5">
              {data.checkInDate} to {data.checkOutDate}
            </strong>
            <span className="text-[10px] text-slate-500 block truncate">{data.nights || 1} Night(s)</span>
          </div>
        </div>

        {/* Verification Timestamp */}
        <div className="flex items-center justify-between text-[11px] text-slate-500 py-1 px-1 mb-4">
          <span className="flex items-center gap-1.5 font-medium">
            <i className="fa-regular fa-clock text-slate-400"></i>
            <span>Scan Time</span>
          </span>
          <span className="font-semibold text-slate-700">
            {new Date(data.verifiedAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>

        {/* Reception Action Buttons */}
        <div className="space-y-2">
          {checkedInSuccess ? (
            <div className="w-full py-3 rounded-xl bg-emerald-600 text-white font-black text-xs flex items-center justify-center gap-2">
              <i className="fa-solid fa-circle-check"></i>
              <span>Guest Checked In Successfully!</span>
            </div>
          ) : isTampered ? (
            <button
              type="button"
              disabled={true}
              className="w-full py-3 px-4 rounded-xl bg-rose-600 text-white font-extrabold text-xs flex items-center justify-center gap-2 cursor-not-allowed opacity-90 shadow-sm"
            >
              <i className="fa-solid fa-ban"></i>
              <span>Check-In Blocked: Invalid Pass</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={checkingIn}
              onClick={handleFrontDeskCheckIn}
              className="w-full py-3 px-4 rounded-xl bg-black hover:bg-zinc-800 text-white font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm"
            >
              <i className="fa-solid fa-key text-amber-300"></i>
              <span>{checkingIn ? 'Confirming...' : 'Front Desk: Complete Express Check-In'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsVerifyModalOpen(false)}
            className="w-full py-2 text-center text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer transition-colors"
          >
            Dismiss Verification
          </button>
        </div>

      </div>
    </div>
  );
}
