#![no_std]
//! OrbitPay — milestone escrow for creator payroll on Stellar (Soroban).
//!
//! A sponsor funds a campaign up front; the tokens sit in this contract.
//! The creator submits proof of work (a link / content hash). A verifier
//! (the OrbitPay AI agent, or the sponsor) approves and the escrow releases
//! to the creator. If the deadline passes with no release, the sponsor can
//! refund. Built for Stellar Hacks: Full Orbit (testnet demo).

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, token, Address, Env,
    String, Symbol,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    CampaignNotFound = 3,
    WrongStatus = 4,
    DeadlinePassed = 5,
    DeadlineNotPassed = 6,
    InvalidAmount = 7,
    NotAuthorized = 8,
}

// Campaign lifecycle: 0 Funded -> 1 Submitted -> 2 Released
//                     0/1 -> 3 Refunded (after deadline)
pub const STATUS_FUNDED: u32 = 0;
pub const STATUS_SUBMITTED: u32 = 1;
pub const STATUS_RELEASED: u32 = 2;
pub const STATUS_REFUNDED: u32 = 3;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Campaign {
    pub sponsor: Address,
    pub creator: Address,
    pub title: String,
    pub hashtag: String,
    pub amount: i128,
    pub deadline: u64,
    pub status: u32,
    pub proof: String,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Admin,
    Token,
    Agent,
    Count,
    Campaign(u64),
}

const EVT: Symbol = symbol_short!("orbitpay");

#[contract]
pub struct OrbitPay;

#[contractimpl]
impl OrbitPay {
    /// One-time setup. `token` is the SAC address of the escrow asset
    /// (native XLM SAC on testnet for the demo; USDC SAC on mainnet).
    /// `agent` is the verifier address allowed to approve releases.
    pub fn initialize(env: Env, admin: Address, token: Address, agent: Address) -> Result<(), Error> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(Error::AlreadyInitialized);
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::Agent, &agent);
        env.storage().instance().set(&DataKey::Count, &0u64);
        Ok(())
    }

    /// Sponsor creates + funds a milestone campaign. Tokens move from the
    /// sponsor into this contract in the same transaction.
    pub fn create_campaign(
        env: Env,
        sponsor: Address,
        creator: Address,
        title: String,
        hashtag: String,
        amount: i128,
        deadline: u64,
    ) -> Result<u64, Error> {
        sponsor.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if deadline <= env.ledger().timestamp() {
            return Err(Error::DeadlinePassed);
        }
        let token_addr: Address = env
            .storage()
            .instance()
            .get(&DataKey::Token)
            .ok_or(Error::NotInitialized)?;
        let client = token::Client::new(&env, &token_addr);
        client.transfer(&sponsor, &env.current_contract_address(), &amount);

        let id: u64 = env.storage().instance().get(&DataKey::Count).unwrap_or(0);
        let campaign = Campaign {
            sponsor: sponsor.clone(),
            creator,
            title,
            hashtag,
            amount,
            deadline,
            status: STATUS_FUNDED,
            proof: String::from_str(&env, ""),
        };
        env.storage().persistent().set(&DataKey::Campaign(id), &campaign);
        env.storage().instance().set(&DataKey::Count, &(id + 1));
        env.events().publish((EVT, symbol_short!("created")), (id, amount));
        Ok(id)
    }

    /// Creator submits proof of work (post link or content hash).
    pub fn submit_proof(env: Env, creator: Address, id: u64, proof: String) -> Result<(), Error> {
        creator.require_auth();
        let mut c = Self::load(&env, id)?;
        if c.creator != creator {
            return Err(Error::NotAuthorized);
        }
        if c.status != STATUS_FUNDED {
            return Err(Error::WrongStatus);
        }
        if env.ledger().timestamp() > c.deadline {
            return Err(Error::DeadlinePassed);
        }
        c.proof = proof;
        c.status = STATUS_SUBMITTED;
        env.storage().persistent().set(&DataKey::Campaign(id), &c);
        env.events().publish((EVT, symbol_short!("proof")), id);
        Ok(())
    }

    /// Verifier agent (or sponsor) approves the proof; escrow releases to
    /// the creator.
    pub fn approve_release(env: Env, approver: Address, id: u64) -> Result<(), Error> {
        approver.require_auth();
        let mut c = Self::load(&env, id)?;
        let agent: Address = env
            .storage()
            .instance()
            .get(&DataKey::Agent)
            .ok_or(Error::NotInitialized)?;
        if approver != agent && approver != c.sponsor {
            return Err(Error::NotAuthorized);
        }
        if c.status != STATUS_SUBMITTED {
            return Err(Error::WrongStatus);
        }
        let token_addr: Address = env
            .storage()
            .instance()
            .get(&DataKey::Token)
            .ok_or(Error::NotInitialized)?;
        let client = token::Client::new(&env, &token_addr);
        client.transfer(&env.current_contract_address(), &c.creator, &c.amount);
        c.status = STATUS_RELEASED;
        env.storage().persistent().set(&DataKey::Campaign(id), &c);
        env.events()
            .publish((EVT, symbol_short!("released")), (id, c.amount));
        Ok(())
    }

    /// Sponsor reclaims the escrow after the deadline if it never released.
    pub fn refund(env: Env, sponsor: Address, id: u64) -> Result<(), Error> {
        sponsor.require_auth();
        let mut c = Self::load(&env, id)?;
        if c.sponsor != sponsor {
            return Err(Error::NotAuthorized);
        }
        if c.status != STATUS_FUNDED && c.status != STATUS_SUBMITTED {
            return Err(Error::WrongStatus);
        }
        if env.ledger().timestamp() <= c.deadline {
            return Err(Error::DeadlineNotPassed);
        }
        let token_addr: Address = env
            .storage()
            .instance()
            .get(&DataKey::Token)
            .ok_or(Error::NotInitialized)?;
        let client = token::Client::new(&env, &token_addr);
        client.transfer(&env.current_contract_address(), &c.sponsor, &c.amount);
        c.status = STATUS_REFUNDED;
        env.storage().persistent().set(&DataKey::Campaign(id), &c);
        env.events()
            .publish((EVT, symbol_short!("refunded")), (id, c.amount));
        Ok(())
    }

    pub fn get_campaign(env: Env, id: u64) -> Result<Campaign, Error> {
        Self::load(&env, id)
    }

    pub fn campaign_count(env: Env) -> u64 {
        env.storage().instance().get(&DataKey::Count).unwrap_or(0)
    }

    fn load(env: &Env, id: u64) -> Result<Campaign, Error> {
        env.storage()
            .persistent()
            .get(&DataKey::Campaign(id))
            .ok_or(Error::CampaignNotFound)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger as _};
    use soroban_sdk::token::StellarAssetClient;

    #[test]
    fn full_milestone_flow() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1_000);

        let admin = Address::generate(&env);
        let sponsor = Address::generate(&env);
        let creator = Address::generate(&env);
        let agent = Address::generate(&env);

        let token_id = env.register_stellar_asset_contract_v2(admin.clone());
        let token_addr = token_id.address();
        StellarAssetClient::new(&env, &token_addr).mint(&sponsor, &1_000);

        let contract_id = env.register(OrbitPay, ());
        let client = OrbitPayClient::new(&env, &contract_id);
        client.initialize(&admin, &token_addr, &agent);

        let id = client.create_campaign(
            &sponsor,
            &creator,
            &String::from_str(&env, "Launch reel"),
            &String::from_str(&env, "#OrbitPayDemo"),
            &250,
            &2_000,
        );
        assert_eq!(id, 0);
        assert_eq!(token::Client::new(&env, &token_addr).balance(&sponsor), 750);

        client.submit_proof(
            &creator,
            &id,
            &String::from_str(&env, "https://x.com/creator/status/1 #OrbitPayDemo"),
        );
        client.approve_release(&agent, &id);
        assert_eq!(token::Client::new(&env, &token_addr).balance(&creator), 250);
        assert_eq!(client.get_campaign(&id).status, STATUS_RELEASED);
    }

    #[test]
    fn refund_after_deadline() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1_000);
        let admin = Address::generate(&env);
        let sponsor = Address::generate(&env);
        let creator = Address::generate(&env);
        let agent = Address::generate(&env);
        let token_id = env.register_stellar_asset_contract_v2(admin.clone());
        let token_addr = token_id.address();
        StellarAssetClient::new(&env, &token_addr).mint(&sponsor, &500);
        let contract_id = env.register(OrbitPay, ());
        let client = OrbitPayClient::new(&env, &contract_id);
        client.initialize(&admin, &token_addr, &agent);
        let id = client.create_campaign(
            &sponsor,
            &creator,
            &String::from_str(&env, "Late post"),
            &String::from_str(&env, "#Late"),
            &500,
            &2_000,
        );
        env.ledger().set_timestamp(2_001);
        client.refund(&sponsor, &id);
        assert_eq!(token::Client::new(&env, &token_addr).balance(&sponsor), 500);
        assert_eq!(client.get_campaign(&id).status, STATUS_REFUNDED);
    }
}
