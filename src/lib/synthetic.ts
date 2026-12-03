import type { Location, TripCreate, TripRole } from "./types.ts";

export const CAMPUS_LOCATIONS: Record<string, Location> = {
  campus_gate: { name: "Campus Main Gate", lat: 28.545, lng: 77.1926 },
  north_metro: { name: "North Metro", lat: 28.6448, lng: 77.2167 },
  civil_lines: { name: "Civil Lines", lat: 28.677, lng: 77.224 },
  midtown_cross: { name: "Midtown Cross", lat: 28.61, lng: 77.205 },
  city_center: { name: "City Center", lat: 28.6315, lng: 77.2167 },
  tech_park: { name: "Tech Park", lat: 28.5355, lng: 77.251 },
  nehru_enclave: { name: "Nehru Enclave", lat: 28.5494, lng: 77.2515 },
  south_hostels: { name: "South Hostels", lat: 28.515, lng: 77.185 },
  saket_metro: { name: "Saket Metro", lat: 28.5205, lng: 77.2015 },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Spec = [
  string,
  TripRole,
  keyof typeof CAMPUS_LOCATIONS,
  string,
  string,
  number,
  number,
  number,
  string[]
];

export function generateSyntheticTrips(seed = 42): TripCreate[] {
  const rng = mulberry32(seed);
  const dest = CAMPUS_LOCATIONS.campus_gate;

  const specs: Spec[] = [
    // Corridor 1: North
    ["Aarav", "driver", "civil_lines", "08:00", "08:20", 3, 0, 3.0, ["Mon", "Wed", "Fri"]],
    ["Meera", "driver", "north_metro", "08:15", "08:35", 3, 0, 2.5, ["Mon", "Tue", "Wed", "Thu", "Fri"]],
    ["Kabir", "driver", "north_metro", "08:30", "08:50", 2, 0, 2.5, ["Mon", "Wed", "Fri"]],
    ["Riya", "rider", "north_metro", "08:10", "08:35", 0, 1, 2.5, ["Mon", "Wed", "Fri"]],
    ["Dev", "rider", "midtown_cross", "08:20", "08:50", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    ["Ananya", "rider", "midtown_cross", "08:25", "08:55", 0, 1, 2.0, ["Mon", "Tue", "Wed"]],
    ["Sohan", "rider", "civil_lines", "08:00", "08:25", 0, 1, 2.5, ["Mon", "Wed", "Fri"]],
    ["Naina", "cab_pool", "north_metro", "08:35", "08:55", 0, 1, 2.5, ["Tue", "Thu"]],
    ["Vivaan", "rider", "midtown_cross", "08:40", "09:05", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    // Corridor 2: City Center
    ["Ishaan", "driver", "city_center", "08:15", "08:35", 4, 0, 3.0, ["Mon", "Tue", "Wed", "Thu", "Fri"]],
    ["Tara", "driver", "city_center", "08:45", "09:05", 3, 0, 2.5, ["Mon", "Wed", "Fri"]],
    ["Karan", "rider", "city_center", "08:15", "08:40", 0, 1, 2.5, ["Mon", "Wed", "Fri"]],
    ["Zoya", "rider", "city_center", "08:20", "08:40", 0, 1, 2.5, ["Mon", "Tue", "Wed"]],
    ["Arjun", "rider", "midtown_cross", "08:25", "08:50", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    ["Pooja", "cab_pool", "city_center", "08:45", "09:10", 0, 1, 2.5, ["Mon", "Wed", "Fri"]],
    ["Rohan", "rider", "city_center", "08:50", "09:10", 0, 1, 2.5, ["Tue", "Thu"]],
    ["Diya", "cab_pool", "city_center", "08:50", "09:15", 0, 1, 2.5, ["Mon", "Wed", "Fri"]],
    // Corridor 3: East
    ["Nikhil", "driver", "tech_park", "08:20", "08:40", 3, 0, 2.5, ["Mon", "Tue", "Wed", "Thu", "Fri"]],
    ["Sana", "driver", "nehru_enclave", "08:40", "09:00", 3, 0, 2.5, ["Mon", "Wed", "Fri"]],
    ["Aditya", "rider", "tech_park", "08:20", "08:45", 0, 1, 2.5, ["Mon", "Wed", "Fri"]],
    ["Kavya", "rider", "nehru_enclave", "08:22", "08:48", 0, 1, 2.5, ["Mon", "Tue", "Wed"]],
    ["Varun", "rider", "saket_metro", "08:30", "08:58", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    ["Simran", "rider", "nehru_enclave", "08:40", "09:05", 0, 1, 2.5, ["Mon", "Wed", "Fri"]],
    ["Pranav", "cab_pool", "tech_park", "08:42", "09:08", 0, 1, 2.5, ["Tue", "Thu"]],
    ["Isha", "rider", "saket_metro", "08:48", "09:15", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    // Corridor 4: South
    ["Siddharth", "driver", "south_hostels", "08:25", "08:45", 3, 0, 2.5, ["Mon", "Wed", "Fri"]],
    ["Manya", "driver", "south_hostels", "08:50", "09:10", 3, 0, 2.5, ["Mon", "Tue", "Wed", "Thu"]],
    ["Yash", "rider", "south_hostels", "08:25", "08:45", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    ["Tanya", "rider", "saket_metro", "08:30", "08:55", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    ["Harsh", "cab_pool", "south_hostels", "08:50", "09:15", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    ["Sneha", "cab_pool", "south_hostels", "08:50", "09:15", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    ["Kunal", "cab_pool", "saket_metro", "08:55", "09:20", 0, 1, 2.0, ["Tue", "Thu"]],
    ["Neha", "cab_pool", "saket_metro", "08:55", "09:20", 0, 1, 2.0, ["Mon", "Wed", "Fri"]],
    // Edge Cases
    ["Aryan & Sam", "rider", "city_center", "08:15", "08:40", 0, 2, 2.5, ["Mon", "Wed", "Fri"]],
    ["Vikram", "rider", "civil_lines", "08:40", "09:00", 0, 1, 0.3, ["Mon"]],
    ["Farah", "rider", "tech_park", "10:15", "10:30", 0, 1, 2.0, ["Tue", "Thu"]],
  ];

  return specs.map(
    ([name, role, hubKey, earliest, latest, seatsAvail, seatsNeed, maxDetour, days]) => {
      const base = CAMPUS_LOCATIONS[hubKey];
      const jitterLat = Math.round((base.lat + (rng() * 0.0024 - 0.0012)) * 100000) / 100000;
      const jitterLng = Math.round((base.lng + (rng() * 0.0024 - 0.0012)) * 100000) / 100000;
      return {
        student_name: name,
        role,
        direction: "to_campus",
        origin: { name: base.name, lat: jitterLat, lng: jitterLng },
        destination: dest,
        earliest_departure: earliest,
        latest_departure: latest,
        seats_available: seatsAvail,
        seats_needed: seatsNeed,
        max_detour_km: maxDetour,
        days,
      };
    }
  );
}
