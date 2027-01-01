/**
 * Native map for pinning a doorstep: Google Maps on Android, Apple Maps on iOS (both free in
 * mobile apps). The pin itself is drawn by the screen, fixed in the centre; the customer drags
 * the map underneath it. Web uses MapPicker.web.tsx (react-native-maps has no web support).
 */
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import MapView from 'react-native-maps';

import { useTheme } from '@/context/ThemeContext';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface MapPickerHandle {
  animateTo: (center: LatLng) => void;
}

export type MapZoom = 'street' | 'area' | 'country';

const DELTA: Record<MapZoom, number> = { street: 0.004, area: 0.06, country: 22 };

export function MapPicker({
  ref,
  initial,
  zoom,
  onMoveStart,
  onSettle,
}: {
  ref?: Ref<MapPickerHandle>;
  initial: LatLng;
  zoom: MapZoom;
  onMoveStart: () => void;
  onSettle: (center: LatLng) => void;
}) {
  const { scheme } = useTheme();
  const mapRef = useRef<MapView>(null);
  const moving = useRef(false);

  useImperativeHandle(
    ref,
    () => ({
      animateTo: (center) =>
        mapRef.current?.animateToRegion({ ...center, latitudeDelta: DELTA.street, longitudeDelta: DELTA.street }, 450),
    }),
    []
  );

  // Report the starting point too, so the delivery check runs before the first drag.
  useEffect(() => {
    onSettle(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the starting point
  }, []);

  return (
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      initialRegion={{ ...initial, latitudeDelta: DELTA[zoom], longitudeDelta: DELTA[zoom] }}
      userInterfaceStyle={scheme}
      showsUserLocation
      showsMyLocationButton={false}
      showsCompass={false}
      toolbarEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      onRegionChange={() => {
        if (!moving.current) {
          moving.current = true;
          onMoveStart();
        }
      }}
      onRegionChangeComplete={(region) => {
        moving.current = false;
        onSettle({ latitude: region.latitude, longitude: region.longitude });
      }}
    />
  );
}
