"""Deterministic 36-student morning rush synthetic dataset and campus presets."""

from __future__ import annotations

import random

from app.models import Location, TripCreate

CAMPUS_LOCATIONS: dict[str, Location] = {
    "campus_gate": Location(name="Campus Main Gate", lat=28.5450, lng=77.1926),
    "north_metro": Location(name="North Metro", lat=28.6448, lng=77.2167),
    "civil_lines": Location(name="Civil Lines", lat=28.6770, lng=77.2240),
    "midtown_cross": Location(name="Midtown Cross", lat=28.6100, lng=77.2050),
    "city_center": Location(name="City Center", lat=28.6315, lng=77.2167),
    "tech_park": Location(name="Tech Park", lat=28.5355, lng=77.2510),
    "nehru_enclave": Location(name="Nehru Enclave", lat=28.5494, lng=77.2515),
    "south_hostels": Location(name="South Hostels", lat=28.5150, lng=77.1850),
    "saket_metro": Location(name="Saket Metro", lat=28.5205, lng=77.2015),
}


def generate_synthetic_trips(seed: int = 42) -> list[TripCreate]:
    """Generate a realistic 36-student morning rush dataset across 4 campus corridors."""
    rng = random.Random(seed)
    dest = CAMPUS_LOCATIONS["campus_gate"]

    # Deterministic roster of 36 students:
    # - 9 drivers across 4 corridors (with spare capacity for rebalancing demos)
    # - 24 corridor riders/cab-poolers (same-origin + en-route pickups)
    # - 3 intentional edge cases (2-seat rider, tight detour 0.3km, late-window outlier)
    specs: list[tuple[str, str, str, str, str, int, int, float, list[str]]] = [
        # --- Corridor 1: North (Civil Lines -> North Metro -> Midtown Cross -> Campus) ---
        ("Aarav", "driver", "civil_lines", "08:00", "08:20", 3, 0, 3.0, ["Mon", "Wed", "Fri"]),
        ("Meera", "driver", "north_metro", "08:15", "08:35", 3, 0, 2.5, ["Mon", "Tue", "Wed", "Thu", "Fri"]),
        ("Kabir", "driver", "north_metro", "08:30", "08:50", 2, 0, 2.5, ["Mon", "Wed", "Fri"]),
        ("Riya", "rider", "north_metro", "08:10", "08:35", 0, 1, 2.5, ["Mon", "Wed", "Fri"]),
        ("Dev", "rider", "midtown_cross", "08:20", "08:50", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        ("Ananya", "rider", "midtown_cross", "08:25", "08:55", 0, 1, 2.0, ["Mon", "Tue", "Wed"]),
        ("Sohan", "rider", "civil_lines", "08:00", "08:25", 0, 1, 2.5, ["Mon", "Wed", "Fri"]),
        ("Naina", "cab_pool", "north_metro", "08:35", "08:55", 0, 1, 2.5, ["Tue", "Thu"]),
        ("Vivaan", "rider", "midtown_cross", "08:40", "09:05", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        # --- Corridor 2: City Center -> Midtown Cross -> Campus ---
        ("Ishaan", "driver", "city_center", "08:15", "08:35", 4, 0, 3.0, ["Mon", "Tue", "Wed", "Thu", "Fri"]),
        ("Tara", "driver", "city_center", "08:45", "09:05", 3, 0, 2.5, ["Mon", "Wed", "Fri"]),
        ("Karan", "rider", "city_center", "08:15", "08:40", 0, 1, 2.5, ["Mon", "Wed", "Fri"]),
        ("Zoya", "rider", "city_center", "08:20", "08:40", 0, 1, 2.5, ["Mon", "Tue", "Wed"]),
        ("Arjun", "rider", "midtown_cross", "08:25", "08:50", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        ("Pooja", "cab_pool", "city_center", "08:45", "09:10", 0, 1, 2.5, ["Mon", "Wed", "Fri"]),
        ("Rohan", "rider", "city_center", "08:50", "09:10", 0, 1, 2.5, ["Tue", "Thu"]),
        ("Diya", "cab_pool", "city_center", "08:50", "09:15", 0, 1, 2.5, ["Mon", "Wed", "Fri"]),
        # --- Corridor 3: East (Tech Park / Nehru Enclave -> Saket Metro -> Campus) ---
        ("Nikhil", "driver", "tech_park", "08:20", "08:40", 3, 0, 2.5, ["Mon", "Tue", "Wed", "Thu", "Fri"]),
        ("Sana", "driver", "nehru_enclave", "08:40", "09:00", 3, 0, 2.5, ["Mon", "Wed", "Fri"]),
        ("Aditya", "rider", "tech_park", "08:20", "08:45", 0, 1, 2.5, ["Mon", "Wed", "Fri"]),
        ("Kavya", "rider", "nehru_enclave", "08:22", "08:48", 0, 1, 2.5, ["Mon", "Tue", "Wed"]),
        ("Varun", "rider", "saket_metro", "08:30", "08:58", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        ("Simran", "rider", "nehru_enclave", "08:40", "09:05", 0, 1, 2.5, ["Mon", "Wed", "Fri"]),
        ("Pranav", "cab_pool", "tech_park", "08:42", "09:08", 0, 1, 2.5, ["Tue", "Thu"]),
        ("Isha", "rider", "saket_metro", "08:48", "09:15", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        # --- Corridor 4: South (South Hostels -> Saket Metro -> Campus) ---
        ("Siddharth", "driver", "south_hostels", "08:25", "08:45", 3, 0, 2.5, ["Mon", "Wed", "Fri"]),
        ("Manya", "driver", "south_hostels", "08:50", "09:10", 3, 0, 2.5, ["Mon", "Tue", "Wed", "Thu"]),
        ("Yash", "rider", "south_hostels", "08:25", "08:45", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        ("Tanya", "rider", "saket_metro", "08:30", "08:55", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        ("Harsh", "cab_pool", "south_hostels", "08:50", "09:15", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        ("Sneha", "cab_pool", "south_hostels", "08:50", "09:15", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        ("Kunal", "cab_pool", "saket_metro", "08:55", "09:20", 0, 1, 2.0, ["Tue", "Thu"]),
        ("Neha", "cab_pool", "saket_metro", "08:55", "09:20", 0, 1, 2.0, ["Mon", "Wed", "Fri"]),
        # --- Edge Cases ---
        # 1) 2-seat group rider (e.g., two roommates commuting together)
        ("Aryan & Sam", "rider", "city_center", "08:15", "08:40", 0, 2, 2.5, ["Mon", "Wed", "Fri"]),
        # 2) Strict detour limit (0.3 km) that stays unmatched if detour is too high
        ("Vikram", "rider", "civil_lines", "08:40", "09:00", 0, 1, 0.3, ["Mon"]),
        # 3) Off-window outlier (late morning class)
        ("Farah", "rider", "tech_park", "10:15", "10:30", 0, 1, 2.0, ["Tue", "Thu"]),
    ]

    trips: list[TripCreate] = []
    for name, role, hub_key, earliest, latest, seats_avail, seats_need, max_detour, days in specs:
        base_loc = CAMPUS_LOCATIONS[hub_key]
        # Slight jitter (~100m) for non-hub uniqueness while remaining deterministic.
        jitter_lat = round(base_loc.lat + rng.uniform(-0.0012, 0.0012), 5)
        jitter_lng = round(base_loc.lng + rng.uniform(-0.0012, 0.0012), 5)
        trips.append(
            TripCreate(
                student_name=name,
                role=role,  # type: ignore[arg-type]
                direction="to_campus",
                origin=Location(name=base_loc.name, lat=jitter_lat, lng=jitter_lng),
                destination=dest,
                earliest_departure=earliest,
                latest_departure=latest,
                seats_available=seats_avail,
                seats_needed=seats_need,
                max_detour_km=max_detour,
                days=days,
            )
        )
    return trips
