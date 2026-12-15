import 'package:flutter/material.dart';

import '../services/package_cars.dart' show kOneDoorCars;

/// A customer-facing service that can be opened from the hub and pinned to the
/// bottom navbar.
class CustomerService {
  const CustomerService({
    required this.id,
    required this.label,
    required this.icon,
    required this.route,
  });

  final String id;
  final String label;
  final IconData icon;
  final String route;
}

const customerServiceCatalog = <CustomerService>[
  CustomerService(
    id: 'cars',
    label: 'Cars',
    icon: Icons.directions_car_outlined,
    route: '/sell',
  ),
  CustomerService(
    id: 'shared',
    label: 'Shared barrels',
    icon: Icons.group_add_outlined,
    route: '/open-barrels',
  ),
  CustomerService(
    id: 'package',
    label: 'Send a package',
    icon: Icons.markunread_mailbox_outlined,
    route: '/package-request',
  ),
  CustomerService(
    id: 'park',
    label: 'Park a car',
    icon: Icons.local_parking_outlined,
    route: '/park',
  ),
  CustomerService(
    id: 'transport',
    label: 'Transport',
    icon: Icons.car_rental_outlined,
    // One door: a car is part of Send a package; the old transport form
    // stays reachable for requests that already exist.
    route: kOneDoorCars ? '/package-request-car' : '/request-transport',
  ),
  CustomerService(
    id: 'purchases',
    label: 'Purchases',
    icon: Icons.receipt_long_outlined,
    route: '/my-purchases',
  ),
  CustomerService(
    id: 'viewings',
    label: 'Car viewings',
    icon: Icons.event_available_outlined,
    route: '/my-viewings',
  ),
  CustomerService(
    id: 'tracking',
    label: 'Tracking',
    icon: Icons.route_outlined,
    route: '/tracking',
  ),
];

const defaultPinnedServiceIds = <String>['cars', 'package', 'tracking'];
const maxPinnedServices = 3;

CustomerService? serviceById(String id) {
  for (final service in customerServiceCatalog) {
    if (service.id == id) return service;
  }
  return null;
}
