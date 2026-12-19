import * as Application from "expo-application";
import { APP_VARIANTS, appVariantForPackage } from "./app-version";

/**
 * Native applicationId cannot be changed by a downloaded JS update. Expo Go
 * and dev clients carry neither package, so a development session runs as
 * Ordo Preview against the preview backend.
 */
export const APP_VARIANT = appVariantForPackage(Application.applicationId) ?? "preview";
export const APP_IDENTITY = APP_VARIANTS[APP_VARIANT];
