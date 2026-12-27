#![no_std]

//! Orbit Procurement Evidence Registry (Soroban Contract)
//!
//! Stores minimal cryptographic commitments to off-chain procurement evidence
//! records so independent organizations can verify commitment existence,
//! attester authorization, ledger-anchored timestamping, and revocation or
//! supersession state without trusting Orbit's centralized database.
//!
//! IMPORTANT LIMITATIONS:
//! This contract does NOT prove truthfulness of off-chain supplier responses,
//! correctness of off-chain validation, independent human identity, or Sybil
//! resistance. Sensitive supplier payloads and buyer details stay off-chain.

use soroban_sdk::{contract, contracterror, contractimpl, contracttype, Address, BytesN, Env};

const RECORD_TTL_THRESHOLD: u32 = 17_280; // ~1 day of ledgers
const RECORD_TTL_BUMP: u32 = 518_400;     // ~30 days of ledgers

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RegistryError {
    AlreadyRegistered = 1,
    NotFound = 2,
    NotAttester = 3,
    AlreadyRevoked = 4,
    AlreadySuperseded = 5,
    InvalidSchemaVersion = 6,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AttestationState {
    Active,
    Revoked,
    Superseded,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AttestationRecord {
    pub commitment: BytesN<32>,
    pub schema_version: u32,
    pub attester: Address,
    pub settlement_ref: BytesN<32>,
    pub scope_commitment: BytesN<32>,
    pub revision: u32,
    pub ledger_sequence: u32,
    pub ledger_timestamp: u64,
    pub state: AttestationState,
    pub reason_hash: Option<BytesN<32>>,
    pub superseded_by: Option<BytesN<32>>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VerificationResult {
    pub exists: bool,
    pub active: bool,
    pub state: AttestationState,
    pub schema_version: u32,
    pub attester: Option<Address>,
    pub ledger_sequence: u32,
    pub ledger_timestamp: u64,
    pub revision: u32,
    pub superseded_by: Option<BytesN<32>>,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Record(BytesN<32>),
    TotalCount,
}

#[contract]
pub struct OrbitEvidenceRegistry;

#[contractimpl]
impl OrbitEvidenceRegistry {
    /// Register a new immutable procurement evidence commitment.
    /// Requires authorization from `attester`. Prevents overwriting an existing commitment.
    pub fn register(
        env: Env,
        attester: Address,
        commitment: BytesN<32>,
        schema_version: u32,
        settlement_ref: BytesN<32>,
        scope_commitment: BytesN<32>,
    ) -> Result<u32, RegistryError> {
        attester.require_auth();
        if schema_version == 0 {
            return Err(RegistryError::InvalidSchemaVersion);
        }
        let key = DataKey::Record(commitment.clone());
        if env.storage().persistent().has(&key) {
            return Err(RegistryError::AlreadyRegistered);
        }

        let ledger_sequence = env.ledger().sequence();
        let ledger_timestamp = env.ledger().timestamp();
        let record = AttestationRecord {
            commitment,
            schema_version,
            attester,
            settlement_ref,
            scope_commitment,
            revision: 1,
            ledger_sequence,
            ledger_timestamp,
            state: AttestationState::Active,
            reason_hash: None,
            superseded_by: None,
        };

        env.storage().persistent().set(&key, &record);
        env.storage()
            .persistent()
            .extend_ttl(&key, RECORD_TTL_THRESHOLD, RECORD_TTL_BUMP);

        let count: u64 = env
            .storage()
            .instance()
            .get(&DataKey::TotalCount)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::TotalCount, &(count + 1));
        env.storage()
            .instance()
            .extend_ttl(RECORD_TTL_THRESHOLD, RECORD_TTL_BUMP);

        Ok(ledger_sequence)
    }

    /// Retrieve the full on-chain attestation record for a commitment, if present.
    pub fn get(env: Env, commitment: BytesN<32>) -> Option<AttestationRecord> {
        let key = DataKey::Record(commitment);
        env.storage().persistent().get(&key)
    }

    /// Independently verify whether a commitment exists and is currently active.
    pub fn verify(env: Env, commitment: BytesN<32>) -> VerificationResult {
        let key = DataKey::Record(commitment);
        match env.storage().persistent().get::<DataKey, AttestationRecord>(&key) {
            Some(rec) => VerificationResult {
                exists: true,
                active: rec.state == AttestationState::Active,
                state: rec.state,
                schema_version: rec.schema_version,
                attester: Some(rec.attester),
                ledger_sequence: rec.ledger_sequence,
                ledger_timestamp: rec.ledger_timestamp,
                revision: rec.revision,
                superseded_by: rec.superseded_by,
            },
            None => VerificationResult {
                exists: false,
                active: false,
                state: AttestationState::Revoked,
                schema_version: 0,
                attester: None,
                ledger_sequence: 0,
                ledger_timestamp: 0,
                revision: 0,
                superseded_by: None,
            },
        }
    }

    /// Revoke an existing commitment. Only the original attester may revoke it.
    pub fn revoke(
        env: Env,
        attester: Address,
        commitment: BytesN<32>,
        reason_hash: BytesN<32>,
    ) -> Result<u32, RegistryError> {
        attester.require_auth();
        let key = DataKey::Record(commitment);
        let mut rec: AttestationRecord = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RegistryError::NotFound)?;

        if rec.attester != attester {
            return Err(RegistryError::NotAttester);
        }
        if rec.state == AttestationState::Revoked {
            return Err(RegistryError::AlreadyRevoked);
        }
        if rec.state == AttestationState::Superseded {
            return Err(RegistryError::AlreadySuperseded);
        }

        rec.state = AttestationState::Revoked;
        rec.reason_hash = Some(reason_hash);
        env.storage().persistent().set(&key, &rec);
        env.storage()
            .persistent()
            .extend_ttl(&key, RECORD_TTL_THRESHOLD, RECORD_TTL_BUMP);

        Ok(env.ledger().sequence())
    }

    /// Atomically supersede an active commitment with a new revision.
    pub fn supersede(
        env: Env,
        attester: Address,
        old_commitment: BytesN<32>,
        new_commitment: BytesN<32>,
        schema_version: u32,
        settlement_ref: BytesN<32>,
        scope_commitment: BytesN<32>,
    ) -> Result<u32, RegistryError> {
        attester.require_auth();
        if schema_version == 0 {
            return Err(RegistryError::InvalidSchemaVersion);
        }
        let old_key = DataKey::Record(old_commitment);
        let mut old_rec: AttestationRecord = env
            .storage()
            .persistent()
            .get(&old_key)
            .ok_or(RegistryError::NotFound)?;

        if old_rec.attester != attester {
            return Err(RegistryError::NotAttester);
        }
        if old_rec.state == AttestationState::Revoked {
            return Err(RegistryError::AlreadyRevoked);
        }
        if old_rec.state == AttestationState::Superseded {
            return Err(RegistryError::AlreadySuperseded);
        }

        let new_key = DataKey::Record(new_commitment.clone());
        if env.storage().persistent().has(&new_key) {
            return Err(RegistryError::AlreadyRegistered);
        }

        let ledger_sequence = env.ledger().sequence();
        let ledger_timestamp = env.ledger().timestamp();

        old_rec.state = AttestationState::Superseded;
        old_rec.superseded_by = Some(new_commitment.clone());
        env.storage().persistent().set(&old_key, &old_rec);
        env.storage()
            .persistent()
            .extend_ttl(&old_key, RECORD_TTL_THRESHOLD, RECORD_TTL_BUMP);

        let new_rec = AttestationRecord {
            commitment: new_commitment,
            schema_version,
            attester,
            settlement_ref,
            scope_commitment,
            revision: old_rec.revision + 1,
            ledger_sequence,
            ledger_timestamp,
            state: AttestationState::Active,
            reason_hash: None,
            superseded_by: None,
        };
        env.storage().persistent().set(&new_key, &new_rec);
        env.storage()
            .persistent()
            .extend_ttl(&new_key, RECORD_TTL_THRESHOLD, RECORD_TTL_BUMP);

        let count: u64 = env
            .storage()
            .instance()
            .get(&DataKey::TotalCount)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::TotalCount, &(count + 1));

        Ok(ledger_sequence)
    }

    /// Return total number of registered commitments.
    pub fn total_count(env: Env) -> u64 {
        env.storage()
            .instance()
            .get(&DataKey::TotalCount)
            .unwrap_or(0)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;
    use soroban_sdk::Env;

    #[test]
    fn register_verify_and_detect_altered() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(OrbitEvidenceRegistry, ());
        let client = OrbitEvidenceRegistryClient::new(&env, &contract_id);

        let attester = Address::generate(&env);
        let commitment = BytesN::from_array(&env, &[1u8; 32]);
        let altered = BytesN::from_array(&env, &[9u8; 32]);
        let settlement = BytesN::from_array(&env, &[2u8; 32]);
        let scope = BytesN::from_array(&env, &[3u8; 32]);

        client.register(&attester, &commitment, &1u32, &settlement, &scope);
        assert_eq!(client.total_count(), 1);

        let v = client.verify(&commitment);
        assert!(v.exists);
        assert!(v.active);
        assert_eq!(v.state, AttestationState::Active);
        assert_eq!(v.revision, 1);
        assert_eq!(v.attester, Some(attester.clone()));

        // Altered commitment is not found -> tamper detected
        let va = client.verify(&altered);
        assert!(!va.exists);
        assert!(!va.active);

        // Duplicate registration fails
        let dup = client.try_register(&attester, &commitment, &1u32, &settlement, &scope);
        assert!(dup.is_err());
    }

    #[test]
    fn revoke_enforces_attester_auth_and_updates_state() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(OrbitEvidenceRegistry, ());
        let client = OrbitEvidenceRegistryClient::new(&env, &contract_id);

        let attester = Address::generate(&env);
        let intruder = Address::generate(&env);
        let commitment = BytesN::from_array(&env, &[4u8; 32]);
        let settlement = BytesN::from_array(&env, &[5u8; 32]);
        let scope = BytesN::from_array(&env, &[6u8; 32]);
        let reason = BytesN::from_array(&env, &[7u8; 32]);

        client.register(&attester, &commitment, &1u32, &settlement, &scope);

        // Intruder cannot revoke another attester's commitment
        assert!(client.try_revoke(&intruder, &commitment, &reason).is_err());

        // Original attester revokes
        client.revoke(&attester, &commitment, &reason);
        let v = client.verify(&commitment);
        assert!(v.exists);
        assert!(!v.active);
        assert_eq!(v.state, AttestationState::Revoked);

        // Double revoke fails
        assert!(client.try_revoke(&attester, &commitment, &reason).is_err());
    }

    #[test]
    fn supersede_links_old_to_new_revision() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(OrbitEvidenceRegistry, ());
        let client = OrbitEvidenceRegistryClient::new(&env, &contract_id);

        let attester = Address::generate(&env);
        let old_c = BytesN::from_array(&env, &[10u8; 32]);
        let new_c = BytesN::from_array(&env, &[11u8; 32]);
        let settlement = BytesN::from_array(&env, &[12u8; 32]);
        let scope = BytesN::from_array(&env, &[13u8; 32]);

        client.register(&attester, &old_c, &1u32, &settlement, &scope);
        client.supersede(&attester, &old_c, &new_c, &1u32, &settlement, &scope);

        let v_old = client.verify(&old_c);
        assert!(v_old.exists);
        assert!(!v_old.active);
        assert_eq!(v_old.state, AttestationState::Superseded);
        assert_eq!(v_old.superseded_by, Some(new_c.clone()));

        let v_new = client.verify(&new_c);
        assert!(v_new.exists);
        assert!(v_new.active);
        assert_eq!(v_new.revision, 2);
        assert_eq!(client.total_count(), 2);
    }
}
