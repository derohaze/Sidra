// SPDX-License-Identifier: AGPL-3.0-or-later

use crate::api::{enforcement::DecisionSubmission, generated::types as generated_types};

pub enum BasisSubmission {
    Enforcement(DecisionSubmission),
    HolderRequest(Option<String>),
    Housekeeping(Option<String>),
}

impl BasisSubmission {
    pub fn internal_note(&self) -> Option<&str> {
        match self {
            Self::Enforcement(submission) => Some(&submission.internal_note),
            Self::HolderRequest(note) | Self::Housekeeping(note) => note.as_deref(),
        }
    }

    pub fn moderation_basis(&self) -> generated_types::ModerationBasis {
        match self {
            Self::Enforcement(submission) => {
                generated_types::ModerationBasis::Enforcement(submission.decision.clone())
            }
            Self::HolderRequest(_) => generated_types::ModerationBasis::HolderRequest,
            Self::Housekeeping(_) => generated_types::ModerationBasis::Housekeeping,
        }
    }
}
