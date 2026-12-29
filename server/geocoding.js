export async function reverseGeocode(lat, lng) {
  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.search = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lng),
    zoom: '18',
    addressdetails: '1',
  }).toString();
  const response = await fetch(url, {
    headers: { 'User-Agent': 'DiemDanhDoanPhuXuan/1.0 (address lookup)' },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw new Error(`Dịch vụ tra địa chỉ trả về HTTP ${response.status}`);
  const result = await response.json();
  if (!result?.address) return null;
  const address = result.address;
  const road = [address.house_number, address.road].filter(Boolean).join(' ');
  const displayName = [...new Set([
    road,
    address.neighbourhood || address.suburb || address.city_district,
    address.city || address.town || address.village,
    address.state,
  ].filter(Boolean))].join(', ') || result.display_name;
  return displayName ? { displayName: String(displayName).slice(0, 500) } : null;
}
