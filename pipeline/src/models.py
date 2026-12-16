"""Pydantic v2 contracts for the exported dataset."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

EntityRole = Literal["YC_REF", "METU70_PORTFOLIO", "TR_CANDIDATE", "EU_CANDIDATE"]
RegionCode = Literal["TR", "EU", "US", "OTHER"]
VerticalName = Literal[
    "Cybersecurity",
    "Defense/Dual-Use",
    "Energy & Climate Tech",
    "Industrial AI",
]
OverlapStatus = Literal["OVERLAP_RISK", "TECH_OR_CUSTOMER_SYNERGY", "NEW_THESIS_EXPANSION"]
GapCode = Literal[
    "UNTAPPED_OPPORTUNITY",
    "HEAVY_B2G_CYCLE",
    "DATA_INTEGRATION_BARRIER",
    "HIGH_CAPEX_HARDWARE",
]
FundingFit = Literal["BOOTSTRAP", "TUBITAK_BIGG", "PRE_SEED_VC"]
GapReason = Literal[
    "Untapped Opportunity",
    "Heavy B2G/Enterprise Cycle",
    "Data/Integration Barrier",
    "High CapEx Hardware",
]
SalesFriction = Literal["Low-Touch SME", "Mid-Market B2B", "Enterprise / B2G"]
GithubMetricsStatus = Literal["ok", "rate_limited", "not_found", "link_only", "error"]
CopySource = Literal["heuristic", "llm"]


class GithubSignal(BaseModel):
    org: str
    profileUrl: str
    publicRepoCount: int | None = None
    totalStars: int | None = None
    lastPushAt: str | None = None
    languages: list[str] = Field(default_factory=list)
    metricsStatus: GithubMetricsStatus


class EvidenceSignal(BaseModel):
    label: str
    sourceUrl: str
    category: Literal["docs", "pricing", "hiring", "compliance", "github", "product"]


class BilingualText(BaseModel):
    tr: str
    en: str


class LocalRival(BaseModel):
    id: str
    displayName: str
    country: str
    website: str
    similarity: float = Field(ge=0, le=1)
    sharedConcepts: list[str] = Field(default_factory=list)


class Signals(BaseModel):
    grantTraction: float = Field(ge=0, le=1)
    githubMomentum: float = Field(ge=0, le=1)
    momentum: float = Field(ge=0.12, le=0.96)
    founderDepth: float = Field(ge=0, le=1)
    stageFit: float = Field(ge=0, le=1)
    grantPrograms: list[str] = Field(default_factory=list)
    github: GithubSignal | None = None


class OverlapInfo(BaseModel):
    status: OverlapStatus
    closestPortfolioName: str | None
    closestPortfolioId: str | None
    closestPortfolioScore: float | None = Field(default=None, ge=0, le=1)
    sameVertical: bool
    sharedConcepts: list[str] = Field(default_factory=list)
    explanationTr: str = ""
    explanationEn: str = ""


class VentureStudio(BaseModel):
    closestLocalName: str | None
    closestLocalId: str | None
    closestLocalWebsite: str | None
    closestLocalCountry: str | None = None
    closestLocalSimilarity: float = Field(ge=0, le=1)
    gapScore: float = Field(ge=0, le=1)
    localizationFitScore: float = Field(ge=0, le=1)
    gapReason: GapReason
    bootstrapViable: bool
    estimatedMvpWeeks: int = Field(ge=4, le=24)
    salesFriction: SalesFriction
    moatTriggers: list[str]
    problemSummary: str = Field(min_length=12)
    localizationAngle: str = Field(min_length=20)
    wedgeMvp: str = Field(min_length=20)
    firstTenCustomers: str = Field(min_length=20)
    softwareFirst: bool
    grantEligibility: str = Field(min_length=20)
    copySource: CopySource
    topLocalRivals: list[LocalRival] = Field(default_factory=list)
    whyGapExists: GapCode = "UNTAPPED_OPPORTUNITY"
    whyGapRationale: BilingualText | None = None
    localizationMoats: list[BilingualText] = Field(default_factory=list)
    wedgeMvpScope: BilingualText | None = None
    cutFromV1: BilingualText | None = None
    suggestedLeanStack: str = ""
    estimatedMonthlyInfraUsd: int | None = Field(default=None, ge=0, le=20000)
    firstTenCustomersPlaybook: BilingualText | None = None
    fundingFit: FundingFit = "TUBITAK_BIGG"


class Coordinates(BaseModel):
    x: float = Field(ge=0, le=100)
    y: float = Field(ge=0, le=100)


class StartupRecord(BaseModel):
    id: str = Field(min_length=3)
    name: str = Field(min_length=2)
    displayName: str = Field(min_length=2)
    legalName: str = Field(min_length=2)
    role: EntityRole
    website: str
    domain: str = Field(min_length=3)
    country: str
    region: RegionCode
    vertical: VerticalName
    tags: list[str]
    oneLiner: str
    description: str = Field(min_length=40, max_length=900)
    batch: str | None = None
    stage: str | None = None
    teamSize: int | None = Field(default=None, ge=0, le=100000)
    sourceName: str
    sourceUrl: str
    fetchedAt: str
    verifiedAt: str
    httpStatus: int = Field(ge=100, le=599)
    verificationNote: str | None = None
    signals: Signals
    coordinates: Coordinates
    clusterId: str
    embedding: list[float] = Field(min_length=384, max_length=384)
    concepts: list[str] = Field(default_factory=list)
    evidenceSignals: list[EvidenceSignal] = Field(default_factory=list)
    hasTechnicalDocs: bool = False
    hasPricingOrSelfServe: bool = False
    hasHiringSignal: bool = False
    complianceAndGrantBadges: list[str] = Field(default_factory=list)
    redFlags: list[BilingualText] = Field(default_factory=list)
    screeningQuestions: list[BilingualText] = Field(default_factory=list)
    overlap: OverlapInfo | None = None
    ventureStudio: VentureStudio | None = None
    isNewInSnapshot: bool = False
    signalDelta: float = 0.0
    deltaNote: BilingualText | None = None

    @field_validator("website", "sourceUrl")
    @classmethod
    def _http_url(cls, value: str) -> str:
        if not value.startswith(("https://", "http://")):
            raise ValueError("URL scheme must be http or https")
        return value


class ClusterRecord(BaseModel):
    id: str
    label: str
    vertical: VerticalName
    ycEuCount: int = Field(ge=0)
    trCount: int = Field(ge=0)
    densityGap: float
    clusterLabelTr: str = ""
    clusterLabelEn: str = ""
    ycCount: int = Field(default=0, ge=0)
    euCount: int = Field(default=0, ge=0)
    gapRatio: float = 0.0


class SourceAudit(BaseModel):
    name: str
    url: str
    fetchedAt: str
    httpStatus: int
    recordCount: int


class Methodology(BaseModel):
    similarity: str
    composite: str
    overlap: str
    gapScore: str
    founderFit: str
    pii: str
    tracking: str


class DatasetMeta(BaseModel):
    generatedAt: str
    pipelineVersion: str
    embeddingModel: str
    projection: str
    counts: dict[str, int]
    sources: list[SourceAudit]
    methodology: Methodology


class DatasetFile(BaseModel):
    meta: DatasetMeta
    clusters: list[ClusterRecord]
    startups: list[StartupRecord]
