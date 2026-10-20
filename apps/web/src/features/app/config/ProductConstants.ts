// SPDX-License-Identifier: AGPL-3.0-or-later

interface BootstrapBrandingWindow extends Window {
	__SIDRA_BOOTSTRAP__?: {
		instance?: {
			app_public?: {
				branding?: {
					product_name?: string | null;
					premium_product_name?: string | null;
				} | null;
			} | null;
		} | null;
	};
}

function getBootstrapProductName(): string {
	if (typeof window === 'undefined') {
		return 'Sidra';
	}
	const productName = (window as BootstrapBrandingWindow).__SIDRA_BOOTSTRAP__?.instance?.app_public?.branding?.product_name?.trim();
	return productName || 'Sidra';
}

function getBootstrapPremiumProductName(): string {
	if (typeof window === 'undefined') {
		return 'Premium';
	}
	const premiumProductName = (window as BootstrapBrandingWindow).__SIDRA_BOOTSTRAP__?.instance?.app_public?.branding?.premium_product_name?.trim();
	return premiumProductName || 'Premium';
}

export const PRODUCT_NAME = getBootstrapProductName();
export const PREMIUM_PRODUCT_NAME = getBootstrapPremiumProductName();
export const PREMIUM_PRODUCT_FULL_NAME = `${PRODUCT_NAME} ${PREMIUM_PRODUCT_NAME}`;

// The API hard-codes the instance admin panel's built-in OAuth app as 'Sidra Admin'; show it under the product name.
export function displayApplicationName(name: string): string {
	return name.trim() === 'Sidra Admin' ? `${PRODUCT_NAME} Admin` : name;
}

// Public alias required by upstream premium purchase copy; Sidra uses Premium as its default name.
export const DEFAULT_PREMIUM_PRODUCT_NAME = 'Premium';
