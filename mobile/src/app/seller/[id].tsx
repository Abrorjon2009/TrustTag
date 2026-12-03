import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { SellerProfileModal } from '../../components/SellerProfileModal';
import { useAppModals } from '../../context/AppModalsContext';
import { closeModalRoute } from '../../utils/navigation';

// Deep link: trusttag://seller/<id>
export default function SellerRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { openProduct } = useAppModals();

  return (
    <SellerProfileModal
      sellerId={id ?? null}
      visible
      onClose={closeModalRoute}
      onSelectProduct={openProduct}
    />
  );
}
