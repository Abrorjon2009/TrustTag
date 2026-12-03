import React, { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ProductDetailModal } from '../../components/ProductDetailModal';
import { useAppModals } from '../../context/AppModalsContext';
import { api } from '../../api/client';
import { Product } from '../../types';
import { closeModalRoute } from '../../utils/navigation';

// Deep link: trusttag://product/<id>. Opening from a list reuses the product
// already loaded there; a cold deep link fetches it.
export default function ProductRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getCachedProduct, openSeller, openAuth, startTrade } = useAppModals();
  const [product, setProduct] = useState<Product | null>(() => (id ? getCachedProduct(id) : null));

  useEffect(() => {
    if (!id || product?.id === id) return;
    let cancelled = false;
    api
      .getProduct(id)
      .then((p) => {
        if (!cancelled) setProduct(p);
      })
      .catch((err) => {
        console.error('Failed to load product:', err);
        if (!cancelled) closeModalRoute();
      });
    return () => {
      cancelled = true;
    };
  }, [id, product?.id]);

  return (
    <ProductDetailModal
      product={product}
      visible={Boolean(product)}
      onClose={closeModalRoute}
      onStartTrade={async (p, agreedPrice) => {
        const tradeId = await startTrade(p, agreedPrice);
        if (tradeId) router.replace(`/trade/${tradeId}`);
      }}
      onOpenSellerProfile={openSeller}
      onRequireAuth={openAuth}
    />
  );
}
