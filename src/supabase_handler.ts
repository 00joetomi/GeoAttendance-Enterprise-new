import { Request, Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { GoogleGenAI, Type } from "@google/genai";

// Ensure environment variables are correctly populated
const supabaseUrl = process.env.SUPABASE_URL || "https://pugwhiipjiuhklbkqxrt.supabase.co";
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const geminiApiKey = process.env.GEMINI_API_KEY || "";

// Mathematical distance helper: Haversine Formula (Meters)
function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const EARTH_RADIUS = 6371e3; // Earth's radius in meters
  const radLat1 = (lat1 * Math.PI) / 180;
  const radLat2 = (lat2 * Math.PI) / 180;
  const diffLat = ((lat2 - lat1) * Math.PI) / 180;
  const diffLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(diffLat / 2) * Math.sin(diffLat / 2) +
    Math.cos(radLat1) * Math.cos(radLat2) * Math.sin(diffLon / 2) * Math.sin(diffLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS * c;
}

/**
 * Enterprise Secure Attendance verification Handler
 * Relies on high-precision Geofencing & Google AI Studio (Gemini Model)
 * to evaluate check-ins contextually and profile anomalies (GPS Spoofing, etc.)
 */
export async function secureCheckInHandler(req: Request, res: Response) {
  try {
    const { employeeId, verificationLatitude, verificationLongitude, deviceMetadata } = req.body;

    if (!employeeId || verificationLatitude === undefined || verificationLongitude === undefined) {
      return res.status(400).json({ error: "Missing required fields: employeeId, verificationLatitude, verificationLongitude" });
    }

    if (!supabaseServiceRoleKey) {
      return res.status(500).json({ error: "Supabase service role credential is not configured server-side" });
    }

    if (!geminiApiKey) {
      return res.status(500).json({ error: "Gemini AI API key is not configured server-side" });
    }

    // Initialize Supabase Client securely
    const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);

    // Get the employee's assigned coordinate parameters from Supabase Postgres
    const { data: employee, error: empError } = await supabase
      .from("employees")
      .select("employee_id, employee_name, department_code, target_geofence_latitude, target_geofence_longitude, acceptable_radius_meters")
      .eq("employee_id", employeeId)
      .single();

    if (empError || !employee) {
      return res.status(404).json({ error: `Employee metadata could not be retrieved: ${empError?.message || 'Not found'}` });
    }

    // Step 1: Compute high-precision geofencing clearance mathematically
    const distanceMeters = calculateHaversineDistance(
      employee.target_geofence_latitude,
      employee.target_geofence_longitude,
      verificationLatitude,
      verificationLongitude
    );

    const geofenceMatchSuccess = distanceMeters <= employee.acceptable_radius_meters;

    // Step 2: Initialize official @google/genai secure client
    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    // Request Gemini to run comprehensive anomaly spoofing detection, risk assessment, and contextual profile evaluation
    const geminiResponse = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: `
        Analyze this employee verification payload for potential GPS spoofing, coordinate discrepancies, and device metadata evaluation:
        - Employee: ${employee.employee_name} (ID: ${employee.employee_id}, Dept: ${employee.department_code})
        - Permitted Work site Geofence coordinates: [${employee.target_geofence_latitude}, ${employee.target_geofence_longitude}]
        - Registered Allowed Radius: ${employee.acceptable_radius_meters} meters
        - Employee Check-In Verification coordinates: [${verificationLatitude}, ${verificationLongitude}]
        - Computed Haversine Distance Difference: ${distanceMeters.toFixed(2)} meters
        - Geofence Mathematical Perimeter Match: ${geofenceMatchSuccess ? "SUCCESS" : "OUT_OF_BOUNDS"}
        - Device Metadata: ${JSON.stringify(deviceMetadata || {})}
        
        Assign a final verification assessment status ('Passed', 'Failed', 'Flagged', or 'Pending').
        'Passed' is only valid if geofence is mathematically matched and device metadata is secure & authentic.
        'Failed' if there's mathematical mismatch or explicit risk.
        'Flagged' if coordinates are nearby but device indicates emulation, simulated mock location, or suspicious browser fingerprint tags.
      `,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            ai_analysis_status: {
              type: Type.STRING,
              description: "Must be 'Passed', 'Failed', 'Flagged', or 'Pending'.",
            },
            ai_analysis_summary_notes: {
              type: Type.STRING,
              description: "A summary detailing anomalous risk profiling, mathematical checks, and decision logs.",
            },
          },
          required: ["ai_analysis_status", "ai_analysis_summary_notes"],
        },
      },
    });

    // Safely extract the JSON model response
    let aiStatus = "Pending";
    let aiNotes = "AI assessment incomplete";

    const textContent = geminiResponse.text;
    if (textContent) {
      try {
        const result = JSON.parse(textContent.trim());
        aiStatus = result.ai_analysis_status || "Pending";
        aiNotes = result.ai_analysis_summary_notes || "Completed contextual evaluation";
      } catch (parseErr) {
        console.error("Failed to parse Gemini model output as JSON. Fallback mapping applied.", parseErr);
        aiStatus = geofenceMatchSuccess ? "Passed" : "Failed";
        aiNotes = `Raw Model Text: ${textContent.slice(0, 200)}`;
      }
    }

    // Step 3: Pipe and persist verified transaction entry directly into Supabase database
    const { data: logEntry, error: logError } = await supabase
      .from("attendance_logs")
      .insert({
        employee_id: employee.employee_id,
        verification_latitude: verificationLatitude,
        verification_longitude: verificationLongitude,
        geofence_match_success: geofenceMatchSuccess,
        ai_analysis_status: aiStatus,
        ai_analysis_summary_notes: aiNotes,
      })
      .select()
      .single();

    if (logError) {
      return res.status(500).json({ error: `Failed to persist attendance log: ${logError.message}` });
    }

    // Respond securely to the client containing log payload
    return res.status(200).json({
      success: true,
      data: {
        logId: logEntry.log_id,
        employeeId: logEntry.employee_id,
        timestamp: logEntry.timestamp_with_timezone,
        geofenceMatch: logEntry.geofence_match_success,
        aiStatus: logEntry.ai_analysis_status,
        aiNotes: logEntry.ai_analysis_summary_notes,
      },
    });
  } catch (error: any) {
    console.error("Critical server error encountered:", error);
    return res.status(500).json({ error: `Internal server failure: ${error?.message || String(error)}` });
  }
}
