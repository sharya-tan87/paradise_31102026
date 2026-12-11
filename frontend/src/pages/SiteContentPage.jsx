import React from 'react';
import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import SiteContentPanel from '../components/SiteContentPanel';
import { PAGE_TITLE } from '../components/ui/styles';

const TABS = ['promotions', 'testimonials'];

const tabClass = ({ selected }) =>
    `inline-flex items-center min-h-[44px] px-4 py-2 rounded-lg border font-medium transition-colors `
    + `focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${selected
        ? 'bg-brand text-white border-brand'
        : 'bg-white text-brand-dark border-brand hover:bg-brand-light'}`;

/**
 * Dashboard > Website content (managers and admins): the home page's promotional packages and
 * patient testimonials. Opens on Promotions, so editing one is sidebar link > Edit > Save.
 */
const SiteContentPage = () => {
    const { t } = useTranslation();

    return (
        <DashboardLayout title={t('websiteContent.title')}>
            <div className="mb-8">
                <h1 className={`${PAGE_TITLE} flex items-center gap-3`}>
                    <Globe className="text-brand flex-shrink-0" aria-hidden="true" />
                    {t('websiteContent.title')}
                </h1>
                <p className="text-body mt-2 max-w-3xl">{t('websiteContent.subtitle')}</p>
            </div>

            <TabGroup>
                <TabList className="mb-8 flex flex-wrap gap-2">
                    {TABS.map((kind) => (
                        <Tab key={kind} className={tabClass}>{t(`websiteContent.tabs.${kind}`)}</Tab>
                    ))}
                </TabList>
                <TabPanels>
                    {TABS.map((kind) => (
                        <TabPanel key={kind} className="focus:outline-none">
                            <SiteContentPanel kind={kind} />
                        </TabPanel>
                    ))}
                </TabPanels>
            </TabGroup>
        </DashboardLayout>
    );
};

export default SiteContentPage;
