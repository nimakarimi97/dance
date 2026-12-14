import { Account, Analytics, Client, Functions, Storage, TablesDB } from 'appwrite'
import { isFeatureEnabled } from '../config/features.js'
import { createWebAnalytics } from './web-analytics.js'

// Public values are safe in the browser. Security is enforced by Appwrite permissions.
export const appwriteConfig = {
  endpoint: import.meta.env.VITE_APPWRITE_ENDPOINT || 'https://fra.cloud.appwrite.io/v1',
  projectId: import.meta.env.VITE_APPWRITE_PROJECT_ID || 'dance-salsa-bachata',
  databaseId: import.meta.env.VITE_APPWRITE_DATABASE_ID || 'dance',
  figuresTableId: import.meta.env.VITE_APPWRITE_FIGURES_TABLE_ID || 'figures',
  libraryFunctionId: import.meta.env.VITE_APPWRITE_LIBRARY_FUNCTION_ID || 'dance-library',
  userManagementFunctionId: import.meta.env.VITE_APPWRITE_USER_MANAGEMENT_FUNCTION_ID || 'dance-user-management',
  mediaBucketId: import.meta.env.VITE_APPWRITE_MEDIA_BUCKET_ID || 'figure-media',
  r2AccountId: import.meta.env.VITE_R2_ACCOUNT_ID || '',
  r2BucketName: import.meta.env.VITE_R2_BUCKET_NAME || 'dance-videos',
  analyticsPropertyId: import.meta.env.VITE_APPWRITE_ANALYTICS_PROPERTY_ID || 'dance-web',
  analyticsOrigin: import.meta.env.VITE_APPWRITE_ANALYTICS_ORIGIN || 'https://dance.nimakarimi.me',
}

const client = new Client()
  .setEndpoint(appwriteConfig.endpoint)
  .setProject(appwriteConfig.projectId)

export const account = new Account(client)
export const functions = new Functions(client)
export const tablesDB = new TablesDB(client)
export const storage = new Storage(client)
export const webAnalytics = createWebAnalytics({
  analytics: new Analytics(client),
  propertyId: appwriteConfig.analyticsPropertyId,
  origin: appwriteConfig.analyticsOrigin,
  enabled: isFeatureEnabled('analytics'),
})
export { client }
