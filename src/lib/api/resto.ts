import apiClient from './axios';
import type { Restaurant, RestaurantDetail, RestaurantFilter } from '@/types';

export type { Restaurant };

// Cache untuk menyimpan data McDonald dan KFC dari API
let mcdonaldCache: RestaurantDetail | null = null;
let kfcCache: RestaurantDetail | null = null;
let cacheExpireTime = 0;

const CACHE_DURATION = 1000 * 60 * 10; // 10 minutes

export async function findAndCacheRestaurants() {
  // Check if cache is still valid
  if (
    (mcdonaldCache && kfcCache && Date.now() < cacheExpireTime) ||
    (mcdonaldCache && kfcCache)
  ) {
    return { mcdonaldCache, kfcCache };
  }

  try {
    // Fetch all restaurants to find McDonald and KFC
    const { data } = await apiClient.get('/api/resto', {
      params: { limit: 100 },
    });
    const restaurants = toArray(data);

    // Find McDonald and KFC
    const mcdonal = restaurants.find(
      (r) =>
        r.name?.toLowerCase().includes('mcdonald') ||
        r.name?.toLowerCase().includes("mcd's")
    );
    const kfc = restaurants.find((r) => r.name?.toLowerCase().includes('kfc'));

    // Fetch detail for McDonald
    if (mcdonal && !mcdonaldCache) {
      try {
        const { data: mcData } = await apiClient.get(
          `/api/resto/${mcdonal.id}`,
          {
            params: { limitMenu: 20, limitReview: 10 },
          }
        );
        mcdonaldCache =
          (mcData as { data: RestaurantDetail }).data ??
          (mcData as RestaurantDetail);
      } catch {
        // Fallback to basic data
        mcdonaldCache = mcdonal as RestaurantDetail;
      }
    }

    // Fetch detail for KFC
    if (kfc && !kfcCache) {
      try {
        const { data: kfcData } = await apiClient.get(`/api/resto/${kfc.id}`, {
          params: { limitMenu: 20, limitReview: 10 },
        });
        kfcCache =
          (kfcData as { data: RestaurantDetail }).data ??
          (kfcData as RestaurantDetail);
      } catch {
        // Fallback to basic data
        kfcCache = kfc as RestaurantDetail;
      }
    }

    cacheExpireTime = Date.now() + CACHE_DURATION;
  } catch (error) {
    console.error('Error fetching McDonald and KFC:', error);
  }

  return { mcdonaldCache, kfcCache };
}

function toArray(data: unknown): Restaurant[] {
  if (!data) return [];
  if (Array.isArray(data)) return data as Restaurant[];
  const d = data as Record<string, unknown>;
  // { data: { recommendations: [] } }
  if (d.data && typeof d.data === 'object') {
    const inner = d.data as Record<string, unknown>;
    if (Array.isArray(inner.recommendations))
      return inner.recommendations as Restaurant[];
    if (Array.isArray(inner.restaurants))
      return inner.restaurants as Restaurant[];
  }
  if (Array.isArray(d.data)) return d.data as Restaurant[];
  if (Array.isArray(d.restaurants)) return d.restaurants as Restaurant[];
  if (Array.isArray(d.recommendations))
    return d.recommendations as Restaurant[];
  if (Array.isArray(d.items)) return d.items as Restaurant[];
  return [];
}

export async function getRestaurants(
  params?: RestaurantFilter
): Promise<Restaurant[]> {
  const { data } = await apiClient.get('/api/resto', { params });
  let restaurants = toArray(data);

  // Add cached McDonald and KFC data if no params filter (showing all restaurants)
  if (!params || Object.keys(params).length === 0) {
    const { mcdonaldCache, kfcCache } = await findAndCacheRestaurants();

    // Remove duplicates if they exist
    const mcdId = mcdonaldCache?.id;
    const kfcId = kfcCache?.id;

    restaurants = restaurants.filter(
      (r) => String(r.id) !== String(mcdId) && String(r.id) !== String(kfcId)
    );

    // Add to the beginning and end
    if (mcdonaldCache) {
      restaurants = [mcdonaldCache, ...restaurants];
    }
    if (kfcCache) {
      restaurants = [...restaurants, kfcCache];
    }
  }

  return restaurants;
}

export async function getRestaurantById(
  id: string,
  params?: { limitMenu?: number; limitReview?: number }
): Promise<RestaurantDetail> {
  // Check cached McDonald and KFC data
  const { mcdonaldCache, kfcCache } = await findAndCacheRestaurants();

  if (mcdonaldCache && String(mcdonaldCache.id) === String(id)) {
    return mcdonaldCache;
  }
  if (kfcCache && String(kfcCache.id) === String(id)) {
    return kfcCache;
  }

  // Try to fetch from API
  try {
    const { data } = await apiClient.get(`/api/resto/${id}`, { params });
    return (
      (data as { data: RestaurantDetail }).data ?? (data as RestaurantDetail)
    );
  } catch (error) {
    throw error;
  }
}

export async function searchRestaurants(
  q: string,
  params?: { page?: number; limit?: number }
): Promise<Restaurant[]> {
  let results: Restaurant[] = [];

  // Search cached McDonald and KFC data
  const lowerQ = q.toLowerCase();
  const { mcdonaldCache, kfcCache } = await findAndCacheRestaurants();

  if (
    mcdonaldCache &&
    (lowerQ.includes('mcdonald') || lowerQ.includes("mcd's"))
  ) {
    results.push(mcdonaldCache);
  }
  if (kfcCache && lowerQ.includes('kfc')) {
    results.push(kfcCache);
  }

  // Also search from API
  try {
    const { data } = await apiClient.get('/api/resto/search', {
      params: { q, ...params },
    });
    const apiResults = toArray(data);
    const mcdId = mcdonaldCache?.id;
    const kfcId = kfcCache?.id;

    results = [
      ...results,
      ...apiResults.filter(
        (r) => String(r.id) !== String(mcdId) && String(r.id) !== String(kfcId)
      ),
    ];
  } catch {
    // If API fails, just return cached results
  }

  return results;
}

export async function getBestSellers(params?: {
  page?: number;
  limit?: number;
}): Promise<Restaurant[]> {
  const { data } = await apiClient.get('/api/resto/best-seller', { params });
  return toArray(data);
}

export async function getRecommended(params?: {
  page?: number;
  limit?: number;
}): Promise<Restaurant[]> {
  // Always fetch McDonald's and KFC first
  const { mcdonaldCache, kfcCache } = await findAndCacheRestaurants();
  const requestedLimit = params?.limit ?? 12;

  try {
    const { data } = await apiClient.get('/api/resto/recommended', { params });
    let recommended = toArray(data);

    const mcdId = mcdonaldCache?.id;
    const kfcId = kfcCache?.id;

    // Remove duplicates if they exist in recommended
    const filteredRecommended = recommended.filter(
      (r) => String(r.id) !== String(mcdId) && String(r.id) !== String(kfcId)
    );

    // If not enough recommended items, fallback to getting all restaurants
    // Threshold: if we get less than 70% of requested limit
    const insufficientData = filteredRecommended.length < requestedLimit * 0.7;
    
    if (insufficientData) {
      try {
        const allRestos = await getRestaurants({ limit: requestedLimit });
        // Remove McDonald and KFC to avoid duplicates
        const filtered = allRestos.filter(
          (r) => String(r.id) !== String(mcdId) && String(r.id) !== String(kfcId)
        );
        
        const result = [];
        if (mcdonaldCache) result.push(mcdonaldCache);
        result.push(...filtered);
        if (kfcCache) result.push(kfcCache);
        
        return result;
      } catch {
        // Continue with original recommended if fallback fails
      }
    }

    // Add McDonald's and KFC to recommended list
    const result = [];
    if (mcdonaldCache) result.push(mcdonaldCache);
    result.push(...filteredRecommended);
    if (kfcCache) result.push(kfcCache);

    return result;
  } catch {
    // Fallback: return all restaurants
    try {
      const allRestos = await getRestaurants({ limit: requestedLimit });
      const mcdId = mcdonaldCache?.id;
      const kfcId = kfcCache?.id;
      
      const filtered = allRestos.filter(
        (r) => String(r.id) !== String(mcdId) && String(r.id) !== String(kfcId)
      );

      const result = [];
      if (mcdonaldCache) result.push(mcdonaldCache);
      result.push(...filtered);
      if (kfcCache) result.push(kfcCache);
      
      return result;
    } catch {
      // Last resort: return cached McDonald's and KFC
      const result = [];
      if (mcdonaldCache) result.push(mcdonaldCache);
      if (kfcCache) result.push(kfcCache);
      return result;
    }
  }
}

export async function getNearby(params?: {
  range?: number;
  limit?: number;
}): Promise<Restaurant[]> {
  const { data } = await apiClient.get('/api/resto/nearby', { params });
  return toArray(data);
}
