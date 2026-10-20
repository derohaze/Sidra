// SPDX-License-Identifier: AGPL-3.0-or-later

pub use sidra_sample_pool::PCM_SLOT_SAMPLES_MAX;
pub type PcmFramePool = sidra_sample_pool::SamplePool<f32, false>;
pub type PooledPcmFrame = sidra_sample_pool::PooledSamples<f32, false>;
pub use sidra_sample_pool::PcmPoolError;
